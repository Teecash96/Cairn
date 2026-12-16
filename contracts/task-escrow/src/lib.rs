#![no_std]
//! Task reward escrow for Cairn, on Stellar (Soroban).
//!
//! Flow:
//! 1. The operator funds a task with USDC. The reward moves into this contract.
//! 2. The operator records the worker's proof hash for the task.
//! 3. The operator approves the proof. The reward goes to the worker's address.
//!
//! Why an operator: Cairn users sign in with Nimiq wallets, not Stellar wallets,
//! so they cannot sign a Stellar transaction yet. The Cairn Worker runs a single
//! Stellar service account (the operator). The Worker checks the team role and
//! wallet session first, then calls this contract.
//!
//! The operator can move funds only out of a task, and only to that task's
//! worker (on approve) or back to the operator (on cancel, before any proof).
//! The operator cannot send escrow funds to any other address.
//!
//! The contract never holds a private key and takes no fee.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token::TokenClient, Address, BytesN, Env,
};

/// Extend a task entry when its remaining time to live drops under ~7 days.
const TTL_THRESHOLD: u32 = 120_960;
/// Keep a task entry for ~30 days after the last touch.
const TTL_EXTEND_TO: u32 = 518_400;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    /// The reward amount must be greater than zero.
    InvalidAmount = 1,
    /// No task exists with this ID.
    TaskNotFound = 2,
    /// The caller is not the owner of this task.
    NotTaskOwner = 3,
    /// The caller is not the assigned worker of this task.
    NotTaskWorker = 4,
    /// The task is not in a state that allows this action.
    InvalidStatus = 5,
    /// The task ID counter is full.
    Overflow = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    /// Reward is held in the contract. A proof can be recorded.
    Funded = 0,
    /// Proof hash is recorded. The owner can approve it.
    ProofSubmitted = 1,
    /// Proof was approved. Reward was paid to the worker.
    Released = 2,
    /// Task was cancelled before any proof. Reward was refunded to the operator.
    Refunded = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Task {
    /// Address that funded the reward. Refunds go here.
    pub owner: Address,
    /// Address that receives the reward after approval.
    pub worker: Address,
    /// Reward amount in the token's smallest unit (USDC has 7 decimals).
    pub amount: i128,
    /// Hash of the proof submitted by the worker, if any.
    pub proof_hash: Option<BytesN<32>>,
    pub status: Status,
}

#[contracttype]
pub enum DataKey {
    /// Address of the reward token (USDC Stellar Asset Contract).
    Token,
    /// Service account allowed to operate the escrow (the Cairn Worker).
    Operator,
    /// Next task ID to hand out.
    NextTaskId,
    /// Task by ID.
    Task(u64),
}

#[contract]
pub struct TaskEscrow;

#[contractimpl]
impl TaskEscrow {
    /// Set the reward token and the operator once, when the contract is deployed.
    pub fn __constructor(env: Env, token: Address, operator: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::Operator, &operator);
        env.storage().instance().set(&DataKey::NextTaskId, &0u64);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Create a task and move its reward from the operator into the contract.
    ///
    /// Returns the new task ID.
    pub fn create_task(env: Env, worker: Address, amount: i128) -> u64 {
        let owner = Self::require_operator(&env);

        if amount <= 0 {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidAmount);
        }

        let task_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextTaskId)
            .unwrap_or(0);
        let next_id = task_id
            .checked_add(1)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, EscrowError::Overflow));

        let task = Task {
            owner: owner.clone(),
            worker,
            amount,
            proof_hash: None,
            status: Status::Funded,
        };

        env.storage().instance().set(&DataKey::NextTaskId, &next_id);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Self::save_task(&env, task_id, &task);

        // Move the reward from the operator to this contract after state is saved.
        Self::token_client(&env).transfer(&owner, &env.current_contract_address(), &amount);

        task_id
    }

    /// Record the proof hash for a funded task.
    ///
    /// The proof stays off-chain. Only its SHA-256 hash goes on-chain.
    pub fn submit_proof(env: Env, task_id: u64, proof_hash: BytesN<32>) {
        Self::require_operator(&env);

        let mut task = Self::load_task(&env, task_id);

        if task.status != Status::Funded {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }

        task.proof_hash = Some(proof_hash);
        task.status = Status::ProofSubmitted;
        Self::save_task(&env, task_id, &task);
    }

    /// Approve the recorded proof and pay the reward to the worker.
    ///
    /// A proof must be recorded first. The reward goes only to the task's worker.
    pub fn approve(env: Env, task_id: u64) {
        Self::require_operator(&env);

        let mut task = Self::load_task(&env, task_id);

        if task.status != Status::ProofSubmitted {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }

        // Save the final state before the external token call.
        task.status = Status::Released;
        Self::save_task(&env, task_id, &task);

        Self::token_client(&env).transfer(
            &env.current_contract_address(),
            &task.worker,
            &task.amount,
        );
    }

    /// Cancel a task and refund the reward to the funder (the operator).
    ///
    /// Allowed only while no proof is recorded. After a proof, only `approve`
    /// can move the reward.
    pub fn cancel(env: Env, task_id: u64) {
        Self::require_operator(&env);

        let mut task = Self::load_task(&env, task_id);

        if task.status != Status::Funded {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }

        task.status = Status::Refunded;
        Self::save_task(&env, task_id, &task);

        Self::token_client(&env).transfer(
            &env.current_contract_address(),
            &task.owner,
            &task.amount,
        );
    }

    /// Read a task by ID.
    pub fn get_task(env: Env, task_id: u64) -> Task {
        Self::load_task(&env, task_id)
    }

    /// Address of the reward token set at deploy time.
    pub fn token(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Token)
            .expect("token not set")
    }

    /// Address of the operator set at deploy time.
    pub fn operator(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Operator)
            .expect("operator not set")
    }

    fn require_operator(env: &Env) -> Address {
        let operator: Address = env
            .storage()
            .instance()
            .get(&DataKey::Operator)
            .expect("operator not set");
        operator.require_auth();
        operator
    }

    fn token_client(env: &Env) -> TokenClient<'_> {
        let address: Address = env
            .storage()
            .instance()
            .get(&DataKey::Token)
            .expect("token not set");
        TokenClient::new(env, &address)
    }

    fn load_task(env: &Env, task_id: u64) -> Task {
        let task: Option<Task> = env.storage().persistent().get(&DataKey::Task(task_id));
        match task {
            Some(task) => {
                env.storage().persistent().extend_ttl(
                    &DataKey::Task(task_id),
                    TTL_THRESHOLD,
                    TTL_EXTEND_TO,
                );
                task
            }
            None => soroban_sdk::panic_with_error!(env, EscrowError::TaskNotFound),
        }
    }

    fn save_task(env: &Env, task_id: u64, task: &Task) {
        let key = DataKey::Task(task_id);
        env.storage().persistent().set(&key, task);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{
        testutils::Address as _,
        token::{StellarAssetClient, TokenClient},
        Address, BytesN, Env,
    };

    struct Setup {
        env: Env,
        contract: TaskEscrowClient<'static>,
        token: TokenClient<'static>,
        operator: Address,
        worker: Address,
    }

    fn setup() -> Setup {
        let env = Env::default();
        env.mock_all_auths();

        let asset_issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(asset_issuer);
        let token_address = sac.address();
        let token = TokenClient::new(&env, &token_address);
        let asset_admin = StellarAssetClient::new(&env, &token_address);

        let operator = Address::generate(&env);
        let worker = Address::generate(&env);

        let contract_id = env.register(TaskEscrow, (&token_address, &operator));
        let contract = TaskEscrowClient::new(&env, &contract_id);

        // 100 USDC (7 decimals) for the operator to fund tasks with.
        asset_admin.mint(&operator, &1_000_000_000);

        Setup {
            env,
            contract,
            token,
            operator,
            worker,
        }
    }

    fn proof(env: &Env, seed: u8) -> BytesN<32> {
        BytesN::from_array(env, &[seed; 32])
    }

    fn escrow_err(error: EscrowError) -> soroban_sdk::Error {
        soroban_sdk::Error::from_contract_error(error as u32)
    }

    const REWARD: i128 = 250_000_000; // 25 USDC

    #[test]
    fn constructor_stores_token_and_operator() {
        let s = setup();
        assert_eq!(s.contract.token(), s.token.address);
        assert_eq!(s.contract.operator(), s.operator);
    }

    #[test]
    fn full_flow_releases_reward_to_worker() {
        let s = setup();
        let hash = proof(&s.env, 7);

        let task_id = s.contract.create_task(&s.worker, &REWARD);
        assert_eq!(task_id, 0);
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000 - REWARD);
        assert_eq!(s.token.balance(&s.contract.address), REWARD);

        let task = s.contract.get_task(&task_id);
        assert_eq!(task.owner, s.operator);
        assert_eq!(task.worker, s.worker);
        assert_eq!(task.amount, REWARD);
        assert_eq!(task.status, Status::Funded);
        assert_eq!(task.proof_hash, None);

        s.contract.submit_proof(&task_id, &hash);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.status, Status::ProofSubmitted);
        assert_eq!(task.proof_hash, Some(hash));
        // Recording a proof does not move funds.
        assert_eq!(s.token.balance(&s.contract.address), REWARD);
        assert_eq!(s.token.balance(&s.worker), 0);

        s.contract.approve(&task_id);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.status, Status::Released);
        assert_eq!(s.token.balance(&s.worker), REWARD);
        assert_eq!(s.token.balance(&s.contract.address), 0);
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000 - REWARD);
    }

    #[test]
    fn ids_increase_for_each_task() {
        let s = setup();
        let first = s.contract.create_task(&s.worker, &REWARD);
        let second_worker = Address::generate(&s.env);
        let second = s.contract.create_task(&second_worker, &1_000_000);
        assert_eq!(first, 0);
        assert_eq!(second, 1);
        assert_eq!(s.token.balance(&s.contract.address), REWARD + 1_000_000);
    }

    #[test]
    fn approve_before_proof_fails() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);

        let result = s.contract.try_approve(&task_id);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.contract.get_task(&task_id).status, Status::Funded);
        assert_eq!(s.token.balance(&s.contract.address), REWARD);
        assert_eq!(s.token.balance(&s.worker), 0);
    }

    #[test]
    fn approve_without_auth_fails() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);
        s.contract.submit_proof(&task_id, &proof(&s.env, 1));

        s.env.set_auths(&[]);
        let result = s.contract.try_approve(&task_id);
        assert!(result.is_err());
        assert_eq!(s.token.balance(&s.worker), 0);
    }

    #[test]
    fn create_without_auth_fails() {
        let s = setup();
        s.env.set_auths(&[]);
        let result = s.contract.try_create_task(&s.worker, &REWARD);
        assert!(result.is_err());
        assert_eq!(s.token.balance(&s.contract.address), 0);
    }

    #[test]
    fn worker_cannot_record_two_proofs() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);
        let first = proof(&s.env, 3);
        s.contract.submit_proof(&task_id, &first);

        let result = s.contract.try_submit_proof(&task_id, &proof(&s.env, 4));
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.contract.get_task(&task_id).proof_hash, Some(first));
    }

    #[test]
    fn approve_pays_only_once() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);
        s.contract.submit_proof(&task_id, &proof(&s.env, 5));
        s.contract.approve(&task_id);

        let result = s.contract.try_approve(&task_id);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.token.balance(&s.worker), REWARD);
    }

    #[test]
    fn cancel_before_proof_refunds_operator() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);

        s.contract.cancel(&task_id);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.status, Status::Refunded);
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000);
        assert_eq!(s.token.balance(&s.contract.address), 0);
        assert_eq!(s.token.balance(&s.worker), 0);

        assert_eq!(
            s.contract.try_approve(&task_id),
            Err(Ok(escrow_err(EscrowError::InvalidStatus)))
        );
        assert_eq!(
            s.contract.try_cancel(&task_id),
            Err(Ok(escrow_err(EscrowError::InvalidStatus)))
        );
    }

    #[test]
    fn cancel_after_proof_fails() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);
        s.contract.submit_proof(&task_id, &proof(&s.env, 6));

        let result = s.contract.try_cancel(&task_id);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.contract.get_task(&task_id).status, Status::ProofSubmitted);
        assert_eq!(s.token.balance(&s.contract.address), REWARD);
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000 - REWARD);
    }

    #[test]
    fn cancel_without_auth_fails() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);

        s.env.set_auths(&[]);
        let result = s.contract.try_cancel(&task_id);
        assert!(result.is_err());
        assert_eq!(s.contract.get_task(&task_id).status, Status::Funded);
    }

    #[test]
    fn zero_and_negative_rewards_fail() {
        let s = setup();
        let zero = s.contract.try_create_task(&s.worker, &0);
        assert_eq!(zero, Err(Ok(escrow_err(EscrowError::InvalidAmount))));

        let negative = s.contract.try_create_task(&s.worker, &-1);
        assert_eq!(negative, Err(Ok(escrow_err(EscrowError::InvalidAmount))));
    }

    #[test]
    fn unfunded_reward_fails_and_leaves_no_task() {
        let env = Env::default();
        env.mock_all_auths();
        let asset_issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(asset_issuer);
        let token_address = sac.address();
        let operator = Address::generate(&env);
        let worker = Address::generate(&env);
        let contract_id = env.register(TaskEscrow, (&token_address, &operator));
        let contract = TaskEscrowClient::new(&env, &contract_id);

        // The operator has no USDC yet.
        let result = contract.try_create_task(&worker, &REWARD);
        assert!(result.is_err());
        assert_eq!(contract.try_get_task(&0), Err(Ok(escrow_err(EscrowError::TaskNotFound))));
    }

    #[test]
    fn unknown_task_returns_not_found() {
        let s = setup();
        assert_eq!(
            s.contract.try_get_task(&99),
            Err(Ok(escrow_err(EscrowError::TaskNotFound)))
        );
        let result = s.contract.try_submit_proof(&99, &proof(&s.env, 8));
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::TaskNotFound))));
        let result = s.contract.try_approve(&99);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::TaskNotFound))));
    }
}
