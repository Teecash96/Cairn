#![no_std]
//! Task reward escrow for Cairn, on Stellar (Soroban).
//!
//! Flow:
//! 1. The operator funds a task with a token (USDC by default). The reward
//!    moves into this contract. A task can be assigned to a worker at once,
//!    or opened as a bounty with no worker yet.
//! 2. The operator records the worker's proof hash and a claim deadline.
//! 3. The task owner approves the proof. The reward goes to the worker.
//!    The task owner can also be a user's own Stellar wallet, so a user can
//!    sign approval and refund calls without the operator key.
//! 4. Before any proof, the owner can cancel and refund the funder.
//! 5. If the owner does not approve before the claim deadline, anyone can
//!    trigger `claim` and the reward goes to the recorded worker.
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
    /// The task has no worker address yet.
    WorkerNotSet = 7,
    /// The claim deadline has not been reached.
    DeadlineNotReached = 8,
    /// The token address is not a valid contract address.
    InvalidToken = 9,
    /// A worker can only be set on an open bounty.
    WorkerAlreadySet = 10,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    /// Reward is held in the contract. A proof can be recorded.
    Funded = 0,
    /// Proof hash is recorded. The owner can approve it, or the worker can
    /// claim it after the deadline.
    ProofSubmitted = 1,
    /// Proof was approved or claimed. Reward was paid to the worker.
    Released = 2,
    /// Task was cancelled before any proof. Reward was refunded to the funder.
    Refunded = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Task {
    /// Address that can approve or cancel the task. For operator-funded tasks
    /// this is the operator; for user-funded or user-approved tasks this can be
    /// the user's own Stellar wallet.
    pub owner: Address,
    /// Address that supplied the reward. Refunds return here.
    pub funder: Address,
    /// Address that receives the reward after approval or claim.
    pub worker: Option<Address>,
    /// Reward amount in the token's smallest unit (USDC has 7 decimals).
    pub amount: i128,
    /// Reward token contract for this task.
    pub token: Address,
    /// Hash of the proof submitted by the worker, if any.
    pub proof_hash: Option<BytesN<32>>,
    /// Unix timestamp after which anyone can call `claim` for the worker.
    /// Zero means no deadline was set.
    pub claim_deadline: u64,
    pub status: Status,
}

#[contracttype]
pub enum DataKey {
    /// Default reward token set at deploy time.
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
    /// Set the default reward token and the operator once, at deploy time.
    pub fn __constructor(env: Env, token: Address, operator: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::Operator, &operator);
        env.storage().instance().set(&DataKey::NextTaskId, &0u64);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Create an assigned task with the default token. The operator signs and
    /// funds it. Returns the new task ID.
    pub fn create_task(env: Env, worker: Address, amount: i128) -> u64 {
        let operator = Self::require_operator(&env);
        let token = Self::default_token(&env);
        Self::create(
            &env,
            operator.clone(),
            operator,
            Some(worker),
            amount,
            token,
        )
    }

    /// Create an assigned task with any Stellar asset contract as the reward
    /// token. The operator signs and funds it.
    pub fn create_task_for(env: Env, worker: Address, amount: i128, token: Address) -> u64 {
        let operator = Self::require_operator(&env);
        Self::create(
            &env,
            operator.clone(),
            operator,
            Some(worker),
            amount,
            token,
        )
    }

    /// Create an assigned task whose owner (the address that signs approval
    /// and refund) is a user's own Stellar wallet. The operator funds the
    /// task, and refunds still return to the operator.
    pub fn create_task_for_owner(
        env: Env,
        owner: Address,
        worker: Address,
        amount: i128,
        token: Address,
    ) -> u64 {
        let operator = Self::require_operator(&env);
        Self::create(&env, owner, operator, Some(worker), amount, token)
    }

    /// Create an open bounty with no worker yet. Any signed player can later
    /// be assigned with `set_worker` before proof. The operator signs and
    /// funds it.
    pub fn create_bounty(env: Env, amount: i128, token: Address) -> u64 {
        let operator = Self::require_operator(&env);
        Self::create(&env, operator.clone(), operator, None, amount, token)
    }

    /// Create an assigned task funded directly by the owner's Stellar wallet.
    /// The owner authorizes both the task and the token transfer, so the reward
    /// never passes through the operator account. Refunds return to the owner.
    pub fn create_task_from_owner(
        env: Env,
        owner: Address,
        worker: Address,
        amount: i128,
        token: Address,
    ) -> u64 {
        owner.require_auth();
        Self::create(&env, owner.clone(), owner, Some(worker), amount, token)
    }

    /// Create an open bounty funded directly by the owner's Stellar wallet.
    /// The owner authorizes the reward and becomes both task owner and funder.
    pub fn create_bounty_from_owner(
        env: Env,
        owner: Address,
        amount: i128,
        token: Address,
    ) -> u64 {
        owner.require_auth();
        Self::create(&env, owner.clone(), owner, None, amount, token)
    }

    /// Assign a worker to an open bounty, while it is still funded and has no
    /// proof. The operator signs this call.
    pub fn set_worker(env: Env, task_id: u64, worker: Address) {
        Self::require_operator(&env);
        let mut task = Self::load_task(&env, task_id);

        if task.status != Status::Funded {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }
        if task.worker.is_some() {
            soroban_sdk::panic_with_error!(&env, EscrowError::WorkerAlreadySet);
        }

        task.worker = Some(worker);
        Self::save_task(&env, task_id, &task);
    }

    /// Record the proof hash and the claim deadline for a funded task.
    ///
    /// The proof stays off-chain. Only its SHA-256 hash goes on-chain. The
    /// deadline is a Unix timestamp; zero disables the deadline.
    pub fn submit_proof(env: Env, task_id: u64, proof_hash: BytesN<32>, claim_deadline: u64) {
        Self::require_operator(&env);

        let mut task = Self::load_task(&env, task_id);

        if task.status != Status::Funded {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }
        if task.worker.is_none() {
            soroban_sdk::panic_with_error!(&env, EscrowError::WorkerNotSet);
        }

        task.proof_hash = Some(proof_hash);
        task.claim_deadline = claim_deadline;
        task.status = Status::ProofSubmitted;
        Self::save_task(&env, task_id, &task);
    }

    /// Approve the recorded proof and pay the reward to the worker.
    ///
    /// The task owner must sign. For operator-funded tasks the owner is the
    /// operator; for a user's Stellar wallet task the user signs this call.
    pub fn approve(env: Env, task_id: u64) {
        let mut task = Self::load_task(&env, task_id);
        task.owner.require_auth();

        if task.status != Status::ProofSubmitted {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }
        let worker = task
            .worker
            .clone()
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, EscrowError::WorkerNotSet));

        // Save the final state before the external token call.
        task.status = Status::Released;
        Self::save_task(&env, task_id, &task);

        TokenClient::new(&env, &task.token).transfer(
            &env.current_contract_address(),
            &worker,
            &task.amount,
        );
    }

    /// Cancel a funded task and refund the reward to the funder.
    ///
    /// Allowed only while no proof is recorded. The task owner must sign.
    pub fn cancel(env: Env, task_id: u64) {
        let mut task = Self::load_task(&env, task_id);
        task.owner.require_auth();

        if task.status != Status::Funded {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }

        task.status = Status::Refunded;
        Self::save_task(&env, task_id, &task);

        TokenClient::new(&env, &task.token).transfer(
            &env.current_contract_address(),
            &task.funder,
            &task.amount,
        );
    }

    /// Claim the reward for the recorded worker after the claim deadline.
    ///
    /// Anyone can trigger this call. The reward can only go to the worker
    /// recorded on the task, so a caller cannot redirect it.
    pub fn claim(env: Env, task_id: u64) {
        let mut task = Self::load_task(&env, task_id);

        if task.status != Status::ProofSubmitted {
            soroban_sdk::panic_with_error!(&env, EscrowError::InvalidStatus);
        }
        if task.claim_deadline == 0 || env.ledger().timestamp() < task.claim_deadline {
            soroban_sdk::panic_with_error!(&env, EscrowError::DeadlineNotReached);
        }
        let worker = task
            .worker
            .clone()
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, EscrowError::WorkerNotSet));

        task.status = Status::Released;
        Self::save_task(&env, task_id, &task);

        TokenClient::new(&env, &task.token).transfer(
            &env.current_contract_address(),
            &worker,
            &task.amount,
        );
    }

    /// Read a task by ID.
    pub fn get_task(env: Env, task_id: u64) -> Task {
        Self::load_task(&env, task_id)
    }

    /// Default reward token set at deploy time.
    pub fn token(env: Env) -> Address {
        Self::default_token(&env)
    }

    /// Address of the operator set at deploy time.
    pub fn operator(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Operator)
            .expect("operator not set")
    }

    fn create(
        env: &Env,
        owner: Address,
        funder: Address,
        worker: Option<Address>,
        amount: i128,
        token: Address,
    ) -> u64 {
        if amount <= 0 {
            soroban_sdk::panic_with_error!(env, EscrowError::InvalidAmount);
        }
        let task_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextTaskId)
            .unwrap_or(0);
        let next_id = task_id
            .checked_add(1)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(env, EscrowError::Overflow));

        let task = Task {
            owner,
            funder: funder.clone(),
            worker,
            amount,
            token: token.clone(),
            proof_hash: None,
            claim_deadline: 0,
            status: Status::Funded,
        };

        env.storage().instance().set(&DataKey::NextTaskId, &next_id);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Self::save_task(env, task_id, &task);

        // Move the reward from the funder to this contract after state is saved.
        TokenClient::new(env, &token).transfer(&funder, &env.current_contract_address(), &amount);

        task_id
    }

    fn default_token(env: &Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Token)
            .expect("token not set")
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
        testutils::{Address as _, Ledger as _},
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
    const DEADLINE: u64 = 1_000;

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
        assert_eq!(task.funder, s.operator);
        assert_eq!(task.worker, Some(s.worker.clone()));
        assert_eq!(task.amount, REWARD);
        assert_eq!(task.token, s.token.address);
        assert_eq!(task.status, Status::Funded);
        assert_eq!(task.proof_hash, None);
        assert_eq!(task.claim_deadline, 0);

        s.contract.submit_proof(&task_id, &hash, &DEADLINE);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.status, Status::ProofSubmitted);
        assert_eq!(task.proof_hash, Some(hash));
        assert_eq!(task.claim_deadline, DEADLINE);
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
        s.contract.submit_proof(&task_id, &proof(&s.env, 1), &DEADLINE);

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
        s.contract.submit_proof(&task_id, &first, &DEADLINE);

        let result = s.contract.try_submit_proof(&task_id, &proof(&s.env, 4), &DEADLINE);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.contract.get_task(&task_id).proof_hash, Some(first));
    }

    #[test]
    fn approve_pays_only_once() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);
        s.contract.submit_proof(&task_id, &proof(&s.env, 5), &DEADLINE);
        s.contract.approve(&task_id);

        let result = s.contract.try_approve(&task_id);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.token.balance(&s.worker), REWARD);
    }

    #[test]
    fn cancel_before_proof_refunds_funder() {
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
        s.contract.submit_proof(&task_id, &proof(&s.env, 6), &DEADLINE);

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
        let result = s.contract.try_submit_proof(&99, &proof(&s.env, 8), &DEADLINE);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::TaskNotFound))));
        let result = s.contract.try_approve(&99);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::TaskNotFound))));
    }

    #[test]
    fn per_task_token_is_stored_and_paid() {
        let env = Env::default();
        env.mock_all_auths();
        let operator = Address::generate(&env);
        let worker = Address::generate(&env);

        let issuer_a = Address::generate(&env);
        let token_a = env.register_stellar_asset_contract_v2(issuer_a);
        let issuer_b = Address::generate(&env);
        let token_b = env.register_stellar_asset_contract_v2(issuer_b);
        StellarAssetClient::new(&env, &token_a.address()).mint(&operator, &1_000_000_000);
        StellarAssetClient::new(&env, &token_b.address()).mint(&operator, &1_000_000_000);

        let contract_id = env.register(TaskEscrow, (&token_a.address(), &operator));
        let contract = TaskEscrowClient::new(&env, &contract_id);

        let task_id = contract.create_task_for(&worker, &REWARD, &token_b.address());
        assert_eq!(contract.get_task(&task_id).token, token_b.address());
        assert_eq!(TokenClient::new(&env, &token_b.address()).balance(&operator), 1_000_000_000 - REWARD);
        assert_eq!(TokenClient::new(&env, &token_a.address()).balance(&operator), 1_000_000_000);

        contract.submit_proof(&task_id, &proof(&env, 9), &DEADLINE);
        contract.approve(&task_id);
        assert_eq!(TokenClient::new(&env, &token_b.address()).balance(&worker), REWARD);
        assert_eq!(TokenClient::new(&env, &token_a.address()).balance(&worker), 0);
    }

    #[test]
    fn user_owned_task_lets_the_user_sign_approve_and_refund() {
        let s = setup();
        let user = Address::generate(&s.env);
        let task_id = s.contract.create_task_for_owner(&user, &s.worker, &REWARD, &s.token.address);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.owner, user);
        assert_eq!(task.funder, s.operator);

        s.env.set_auths(&[]);
        assert!(s.contract.try_cancel(&task_id).is_err());
        assert_eq!(s.contract.get_task(&task_id).status, Status::Funded);

        s.env.mock_all_auths();
        s.contract.cancel(&task_id);
        // Refund returns to the funder (operator), not the user owner.
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000);
        assert_eq!(s.token.balance(&user), 0);
    }

    #[test]
    fn open_bounty_requires_worker_before_proof_and_can_be_claimed() {
        let s = setup();
        let task_id = s.contract.create_bounty(&REWARD, &s.token.address);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.worker, None);
        assert_eq!(task.owner, s.operator);
        assert_eq!(task.status, Status::Funded);

        let early = s.contract.try_submit_proof(&task_id, &proof(&s.env, 10), &DEADLINE);
        assert_eq!(early, Err(Ok(escrow_err(EscrowError::WorkerNotSet))));

        s.contract.set_worker(&task_id, &s.worker);
        assert_eq!(s.contract.get_task(&task_id).worker, Some(s.worker.clone()));
        let again = s.contract.try_set_worker(&task_id, &s.worker);
        assert_eq!(again, Err(Ok(escrow_err(EscrowError::WorkerAlreadySet))));

        s.contract.submit_proof(&task_id, &proof(&s.env, 11), &DEADLINE);
        s.env.ledger().with_mut(|ledger| ledger.timestamp = DEADLINE - 1);
        let early_claim = s.contract.try_claim(&task_id);
        assert_eq!(early_claim, Err(Ok(escrow_err(EscrowError::DeadlineNotReached))));

        s.env.ledger().with_mut(|ledger| ledger.timestamp = DEADLINE + 1);
        s.contract.claim(&task_id);
        assert_eq!(s.contract.get_task(&task_id).status, Status::Released);
        assert_eq!(s.token.balance(&s.worker), REWARD);
    }

    #[test]
    fn owner_funded_task_pulls_tokens_from_owner_and_refunds_owner() {
        let s = setup();
        let owner = Address::generate(&s.env);
        StellarAssetClient::new(&s.env, &s.token.address).mint(&owner, &REWARD);

        s.env.set_auths(&[]);
        assert!(s.contract.try_create_task_from_owner(&owner, &s.worker, &REWARD, &s.token.address).is_err());
        assert_eq!(s.token.balance(&owner), REWARD);

        s.env.mock_all_auths();
        let task_id = s.contract.create_task_from_owner(&owner, &s.worker, &REWARD, &s.token.address);
        let task = s.contract.get_task(&task_id);
        assert_eq!(task.owner, owner);
        assert_eq!(task.funder, owner);
        assert_eq!(s.token.balance(&owner), 0);
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000);
        assert_eq!(s.token.balance(&s.contract.address), REWARD);

        s.contract.cancel(&task_id);
        assert_eq!(s.token.balance(&owner), REWARD);
        assert_eq!(s.contract.get_task(&task_id).status, Status::Refunded);
    }

    #[test]
    fn owner_funded_bounty_can_be_claimed_by_worker_after_deadline() {
        let s = setup();
        let owner = Address::generate(&s.env);
        StellarAssetClient::new(&s.env, &s.token.address).mint(&owner, &REWARD);

        s.env.set_auths(&[]);
        assert!(s.contract.try_create_bounty_from_owner(&owner, &REWARD, &s.token.address).is_err());

        s.env.mock_all_auths();
        let task_id = s.contract.create_bounty_from_owner(&owner, &REWARD, &s.token.address);
        assert_eq!(s.contract.get_task(&task_id).funder, owner);
        assert_eq!(s.contract.get_task(&task_id).worker, None);
        assert_eq!(s.token.balance(&owner), 0);
        assert_eq!(s.token.balance(&s.operator), 1_000_000_000);

        s.contract.set_worker(&task_id, &s.worker);
        s.contract.submit_proof(&task_id, &proof(&s.env, 12), &DEADLINE);
        s.env.ledger().with_mut(|ledger| ledger.timestamp = DEADLINE + 1);
        s.contract.claim(&task_id);
        assert_eq!(s.token.balance(&s.worker), REWARD);
    }

    #[test]
    fn claim_before_proof_fails() {
        let s = setup();
        let task_id = s.contract.create_task(&s.worker, &REWARD);
        s.env.ledger().with_mut(|ledger| ledger.timestamp = DEADLINE + 1);
        let result = s.contract.try_claim(&task_id);
        assert_eq!(result, Err(Ok(escrow_err(EscrowError::InvalidStatus))));
        assert_eq!(s.token.balance(&s.worker), 0);
    }
}
