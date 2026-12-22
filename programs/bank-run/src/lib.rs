//! Bank Run: six depositors, one secret pile of cash, one button.
//!
//! Money lives in `Vault` on Solana and is never delegated. Secrets live in
//! `Books`, inside a private ephemeral rollup, where nobody can read them.
//! All timing is `bank_core::Books::advance`.
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{instruction::Instruction, log::sol_log_data, program::invoke_signed};
use anchor_lang::{Discriminator, InstructionData};
use anchor_spl::associated_token::{get_associated_token_address, AssociatedToken};
use anchor_spl::token::{self, CloseAccount, Mint, MintTo, Token, TokenAccount, Transfer};
use bank_core::{Books as Round, NEVER, SEATS};
use ephemeral_rollups_sdk::access_control::instructions::{
    CloseEphemeralPermissionCpi, CreateEphemeralPermissionCpi,
};
use ephemeral_rollups_sdk::access_control::structs::{EphemeralMembersArgs, EphemeralPermission, Member};
use ephemeral_rollups_sdk::anchor::{delegate, ephemeral, vrf_callback};
use ephemeral_rollups_sdk::consts::{
    EPHEMERAL_VAULT_ID, MAGIC_CONTEXT_ID, MAGIC_PROGRAM_ID, PERMISSION_PROGRAM_ID,
};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::crank::hydra::{ephemeral as hydra, find_ephemeral_crank_pda, CreateArgs};
use ephemeral_rollups_sdk::ephem::{CallHandler, MagicIntentBundleBuilder};
use ephemeral_rollups_sdk::{ActionArgs, ShortAccountMeta};
use ephemeral_rollups_sdk::ephemeral_accounts::EphemeralAccount;
use ephemeral_rollups_sdk::vrf::consts::{
    program_identity_pda, DEFAULT_EPHEMERAL_QUEUE, IDENTITY, VRF_PROGRAM_ID,
};
use ephemeral_rollups_sdk::vrf::instructions::{
    create_request_randomness_ix_const, RequestRandomnessParams,
};
use ephemeral_rollups_sdk::vrf::types::SerializableAccountMeta;
use hydra_api::instruction::{SchedMeta, ScheduledIx};

pub mod state;
pub use state::*;

declare_id!("H8KgAGRT6q1HK63KjN4QcFLKS7Y8kvsVE3UXtkZMpre7");

/// MagicBlock's private rollup on devnet.
pub const TEE_VALIDATOR: Pubkey = pubkey!("MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo");
const VRF_IDENTITY: ([u8; 32], u8) = program_identity_pda(&crate::ID);

#[ephemeral]
#[program]
pub mod bank_run {
    use super::*;

    // ---------------------------------------------------------------- Solana

    /// Once: create the play-dollar mint and the house till NPCs stake from.
    pub fn init_house(ctx: Context<InitHouse>) -> Result<()> {
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.till.to_account_info(),
                    authority: ctx.accounts.house.to_account_info(),
                },
                &[&[HOUSE, &[ctx.bumps.house]]],
            ),
            TILL_SUPPLY,
        )
    }

    /// Top a wallet up with play dollars. Does nothing if it can still play.
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        let held = ctx.accounts.purse.amount;
        if held >= FAUCET_FLOOR {
            return Ok(());
        }
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.purse.to_account_info(),
                    authority: ctx.accounts.house.to_account_info(),
                },
                &[&[HOUSE, &[ctx.bumps.house]]],
            ),
            FAUCET_FILL - held,
        )
    }

    /// Open a table with its vault.
    pub fn open(ctx: Context<Open>, id: u64, stake: u64) -> Result<()> {
        require!((1..=MAX_STAKE).contains(&stake), Oops::BadStake);
        let rent_payer = ctx.accounts.payer.key();
        ctx.accounts.vault.set_inner(Vault {
            id,
            bump: ctx.bumps.vault,
            cash_bump: ctx.bumps.cash,
            locked: false,
            seated: 0,
            stake,
            opened_at: Clock::get()?.unix_timestamp,
            rent_payer,
            host: ctx.accounts.host.key(),
            players: [Pubkey::default(); SEATS],
            wallets: [Pubkey::default(); SEATS],
        });
        ctx.accounts.books.set_inner(Books {
            id,
            bump: ctx.bumps.books,
            phase: Phase::Lobby,
            humans: 0,
            seated: 0,
            stake,
            asked_slot: 0,
            start_slot: 0,
            done_slot: 0,
            rent_payer,
            crank: Pubkey::default(),
            players: [Pubkey::default(); SEATS],
            wallets: [Pubkey::default(); SEATS],
            vrf: [0; 32],
            round: Round::blank(SLOTS_PER_S),
        });
        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.key(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.payer.to_account_info(),
                    to: ctx.accounts.books.to_account_info(),
                },
            ),
            ROLLUP_BUDGET,
        )
    }

    /// Take the next seat and pay the stake. Winnings can only ever go to `wallet`.
    pub fn join(ctx: Context<Join>, wallet: Pubkey) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        let player = ctx.accounts.player.key();
        let i = vault.seated as usize;
        require!(!vault.locked && i < SEATS, Oops::TableClosed);
        require!(!vault.players.contains(&player), Oops::AlreadySeated);
        require!(wallet != Pubkey::default(), Oops::WrongAccounts);
        vault.players[i] = player;
        vault.wallets[i] = wallet;
        vault.seated += 1;
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.purse.to_account_info(),
                    to: ctx.accounts.cash.to_account_info(),
                    authority: ctx.accounts.player.to_account_info(),
                },
            ),
            vault.stake,
        )
    }

    /// Stop taking players. The house stakes for an NPC in every empty seat.
    pub fn lock(ctx: Context<Lock>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        require!(!vault.locked && vault.seated > 0, Oops::TableClosed);
        let waited = Clock::get()?.unix_timestamp - vault.opened_at;
        require!(
            ctx.accounts.caller.key() == vault.host || waited >= LOBBY_TIMEOUT_S,
            Oops::TooEarly
        );
        vault.locked = true;
        // The wait for a stuck round starts now, not when the table opened.
        vault.opened_at = Clock::get()?.unix_timestamp;
        let books = &mut ctx.accounts.books;
        books.humans = vault.seated;
        books.players = vault.players;
        books.wallets = vault.wallets;
        books.phase = Phase::Locked;
        // Until the doors shut this holds the second the table locked, for `deal`.
        books.done_slot = vault.opened_at as u64;
        let npcs = (SEATS - vault.seated as usize) as u64;
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.till.to_account_info(),
                    to: ctx.accounts.cash.to_account_info(),
                    authority: ctx.accounts.house.to_account_info(),
                },
                &[&[HOUSE, &[ctx.bumps.house]]],
            ),
            npcs * vault.stake,
        )
    }

    /// Hand `Books` to the private rollup.
    pub fn send_in(ctx: Context<SendIn>, id: u64) -> Result<()> {
        {
            let data = ctx.accounts.books.try_borrow_data()?;
            let books = Books::try_deserialize(&mut &data[..])?;
            require!(books.phase == Phase::Locked, Oops::WrongPhase);
        }
        ctx.accounts.delegate_books(
            &ctx.accounts.payer,
            &[BOOKS, &id.to_le_bytes()],
            DelegateConfig { validator: Some(TEE_VALIDATOR), ..Default::default() },
        )?;
        Ok(())
    }

    /// Pay everyone and close the table. The rollup schedules this to run as
    /// soon as `Books` is home; anyone may also call it, once.
    pub fn payout<'info>(ctx: Context<'info, Payout<'info>>) -> Result<()> {
        let books = &ctx.accounts.books;
        require!(books.phase == Phase::Settled, Oops::WrongPhase);
        let shares = books.round.payouts(ctx.accounts.vault.stake * SEATS as u64);
        // The whole round, kept in the transaction log after the rent is reclaimed.
        let mut record = Vec::with_capacity(Books::SPACE);
        books.try_serialize(&mut record)?;
        sol_log_data(&[&record]);
        pay(
            &ctx.accounts.vault,
            &ctx.accounts.cash,
            &ctx.accounts.till,
            &ctx.accounts.rent_payer,
            &ctx.accounts.token_program,
            ctx.remaining_accounts,
            shares,
        )
    }

    /// Give every stake back if a table never started, or never came home.
    pub fn refund<'info>(ctx: Context<'info, Refund<'info>>) -> Result<()> {
        let vault = &ctx.accounts.vault;
        let waited = Clock::get()?.unix_timestamp - vault.opened_at;
        let host = ctx.accounts.caller.key() == vault.host;
        let ok = if vault.locked {
            waited >= STUCK_TIMEOUT_S
        } else {
            host || waited >= LOBBY_TIMEOUT_S
        };
        require!(ok, Oops::TooEarly);
        // Once the result is home it is paid, never refunded.
        let books = &ctx.accounts.books;
        if books.owner == &crate::ID {
            let books = Books::try_deserialize(&mut &books.try_borrow_data()?[..])?;
            require!(books.phase != Phase::Settled, Oops::WrongPhase);
        }
        let mut shares = [vault.stake; SEATS];
        if !vault.locked {
            shares[vault.seated as usize..].fill(0);
        }
        pay(
            &ctx.accounts.vault,
            &ctx.accounts.cash,
            &ctx.accounts.till,
            &ctx.accounts.rent_payer,
            &ctx.accounts.token_program,
            ctx.remaining_accounts,
            shares,
        )
    }

    /// Reclaim the rent of a `Books` whose vault was refunded.
    pub fn sweep(ctx: Context<Sweep>) -> Result<()> {
        require!(ctx.accounts.vault.lamports() == 0, Oops::WrongPhase);
        Ok(())
    }

    // ---------------------------------------------------------------- Rollup

    /// Make `Books` unreadable, set out the public table, start the clock.
    pub fn seal(ctx: Context<Seal>) -> Result<()> {
        require!(ctx.accounts.books.phase == Phase::Locked, Oops::WrongPhase);
        let books_ai = ctx.accounts.books.to_account_info();
        let id = ctx.accounts.books.id.to_le_bytes();
        let books_seeds: &[&[u8]] = &[BOOKS, &id, &[ctx.accounts.books.bump]];
        let table_seeds: &[&[u8]] = &[TABLE, &id, &[ctx.bumps.table]];

        CreateEphemeralPermissionCpi {
            payer: books_ai.clone(),
            permissioned_account: books_ai.clone(),
            permission: ctx.accounts.books_permission.to_account_info(),
            vault: ctx.accounts.rent_vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            args: EphemeralMembersArgs { is_private: true, members: vec![] },
        }
        .invoke_signed(&[books_seeds])?;

        let table_ai = ctx.accounts.table.to_account_info();
        EphemeralAccount::new(&books_ai, &table_ai, &ctx.accounts.rent_vault.to_account_info())
            .with_signer_seeds(&[books_seeds, table_seeds])
            .create(Table::SPACE as u32)?;

        // Two jobs, every half second: keep time, then go home once it is over.
        let humans = ctx.accounts.books.humans as usize;
        let books_key = books_ai.key();
        let mut tick = vec![
            SchedMeta::writable(books_key.to_bytes()),
            SchedMeta::writable(table_ai.key().to_bytes()),
        ];
        let mut home = tick.clone();
        for key in [
            ctx.accounts.books_permission.key(),
            ctx.accounts.crank.key(),
            ctx.accounts.rent_vault.key(),
            MAGIC_CONTEXT_ID,
            fee_vault_key(),
        ] {
            home.push(SchedMeta::writable(key.to_bytes()));
        }
        for key in [MAGIC_PROGRAM_ID, PERMISSION_PROGRAM_ID, hydra_id()] {
            home.push(SchedMeta::readonly(key.to_bytes()));
        }
        for i in 0..humans {
            let seat = seat_key(&id, i);
            tick.push(SchedMeta::writable(seat.to_bytes()));
            home.push(SchedMeta::writable(seat.to_bytes()));
            home.push(SchedMeta::writable(EphemeralPermission::find_pda(&seat).0.to_bytes()));
        }
        let (tick_data, home_data) =
            (instruction::Tick {}.data(), instruction::Settle {}.data());
        let mut seed = [0u8; 32];
        seed[..8].copy_from_slice(&id);
        let (crank, _) = find_ephemeral_crank_pda(&books_key.to_bytes(), &seed);
        require!(crank.to_bytes() == ctx.accounts.crank.key().to_bytes(), Oops::WrongAccounts);
        hydra::create(
            &books_ai,
            &ctx.accounts.crank.to_account_info(),
            &ctx.accounts.rent_vault.to_account_info(),
            &ctx.accounts.magic_program.to_account_info(),
            &CreateArgs {
                seed,
                authority: books_key.to_bytes(),
                start_slot: Clock::get()?.slot + TICK_SLOTS,
                interval_slots: TICK_SLOTS,
                remaining: TICKS,
                priority_tip: 0,
                cu_limit: 600_000,
                scheduled: &[
                    ScheduledIx { program_id: crate::ID.to_bytes(), metas: &tick, data: &tick_data },
                    ScheduledIx { program_id: crate::ID.to_bytes(), metas: &home, data: &home_data },
                ],
            },
            &[books_seeds],
        )?;

        let books = &mut ctx.accounts.books;
        books.crank = ctx.accounts.crank.key();
        books.phase = Phase::Sealed;
        let table = Table {
            id: books.id,
            bump: ctx.bumps.table,
            phase: Phase::Sealed,
            humans: books.humans,
            stake: books.stake,
            start_slot: 0,
            players: books.players,
            vrf: [0; 32],
            round: Round::blank(SLOTS_PER_S),
        };
        let mut data = table_ai.try_borrow_mut_data()?;
        table.try_serialize(&mut &mut data[..])?;
        Ok(())
    }

    /// Create a seat that only its player can read.
    pub fn take_seat(ctx: Context<TakeSeat>, index: u8) -> Result<()> {
        let books = &ctx.accounts.books;
        require!(
            books.phase == Phase::Sealed && index < books.humans && books.seated & (1 << index) == 0,
            Oops::WrongPhase
        );
        let id = books.id.to_le_bytes();
        let player = books.players[index as usize];
        let books_ai = books.to_account_info();
        let seat_ai = ctx.accounts.seat.to_account_info();
        let books_seeds: &[&[u8]] = &[BOOKS, &id, &[books.bump]];
        let seat_seeds: &[&[u8]] = &[SEAT, &id, &[index], &[ctx.bumps.seat]];
        EphemeralAccount::new(&books_ai, &seat_ai, &ctx.accounts.rent_vault.to_account_info())
            .with_signer_seeds(&[books_seeds, seat_seeds])
            .create(Seat::SPACE as u32)?;
        Seat {
            id: books.id,
            index,
            bump: ctx.bumps.seat,
            player,
            dealt: false,
            drawer: 0,
            exit: NEVER,
            late: false,
        }
        .try_serialize(&mut &mut seat_ai.try_borrow_mut_data()?[..])?;
        CreateEphemeralPermissionCpi {
            payer: books_ai.clone(),
            permissioned_account: seat_ai,
            permission: ctx.accounts.seat_permission.to_account_info(),
            vault: ctx.accounts.rent_vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            // May read the account. No right to see logs, messages or balances.
            args: EphemeralMembersArgs {
                is_private: true,
                members: vec![Member { flags: 0, pubkey: player }],
            },
        }
        .invoke_signed(&[books_seeds, seat_seeds])?;
        ctx.accounts.books.seated |= 1 << index;
        Ok(())
    }

    /// Ask the oracle for the round's randomness. Only possible once `Books`
    /// and every seat are private, so a secret is never written in the open.
    pub fn deal(ctx: Context<Deal>) -> Result<()> {
        let books = &mut ctx.accounts.books;
        require!(
            books.phase == Phase::Sealed && books.seated == (1 << books.humans) - 1,
            Oops::WrongPhase
        );
        // A round dealt late could still be running when its stakes can be
        // refunded, and a loser would take theirs back.
        let waited = Clock::get()?.unix_timestamp - books.done_slot as i64;
        require!(waited < DEAL_BEFORE_S, Oops::WrongPhase);
        books.phase = Phase::Asked;
        books.asked_slot = Clock::get()?.slot;
        let books_ai = books.to_account_info();
        let mut caller_seed = [0u8; 32];
        caller_seed[..8].copy_from_slice(&books.id.to_le_bytes());
        caller_seed[8..16].copy_from_slice(&books.asked_slot.to_le_bytes());
        let ix: Instruction = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: books_ai.key(),
                oracle_queue: ctx.accounts.oracle_queue.key(),
                callback_program_id: crate::ID,
                callback_discriminator: instruction::OnDeal::DISCRIMINATOR.to_vec(),
                caller_seed,
                accounts_metas: Some(vec![SerializableAccountMeta {
                    pubkey: books_ai.key(),
                    is_signer: false,
                    is_writable: true,
                }]),
                callback_args: None,
            },
            Pubkey::new_from_array(VRF_IDENTITY.0),
        );
        let id = books.id.to_le_bytes();
        let bump = books.bump;
        invoke_signed(
            &ix,
            &[
                books_ai,
                ctx.accounts.program_identity.to_account_info(),
                ctx.accounts.oracle_queue.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
                ctx.accounts.slot_hashes.to_account_info(),
            ],
            &[&[BOOKS, &id, &[bump]], &[IDENTITY, &[VRF_IDENTITY.1]]],
        )?;
        Ok(())
    }

    /// The oracle's answer. Only the VRF program can call this.
    pub fn on_deal(ctx: Context<OnDeal>, randomness: [u8; 32]) -> Result<()> {
        let books = &mut ctx.accounts.books;
        require!(books.phase == Phase::Asked, Oops::WrongPhase);
        let npc = core::array::from_fn(|i| i >= books.humans as usize);
        books.vrf = randomness;
        books.round = Round::deal(&stretch(&randomness), npc, SLOTS_PER_S, books.asked_slot);
        books.phase = Phase::Dealt;
        Ok(())
    }

    /// Bring the public table up to date. Run by the crank; anyone may call it,
    /// because calling it early, late or twice changes nothing.
    pub fn tick<'info>(ctx: Context<'info, Tick<'info>>) -> Result<()> {
        let books = &mut ctx.accounts.books;
        let slot = Clock::get()?.slot;
        match books.phase {
            Phase::Asked if slot > books.asked_slot + DEAL_TIMEOUT_SLOTS => {
                books.phase = Phase::Void;
                books.done_slot = slot;
            }
            Phase::Dealt => {
                let id = books.id.to_le_bytes();
                require!(ctx.remaining_accounts.len() >= books.humans as usize, Oops::WrongAccounts);
                for i in 0..books.humans as usize {
                    let ai = &ctx.remaining_accounts[i];
                    require!(ai.key() == seat_key(&id, i), Oops::WrongAccounts);
                    let mut seat = Account::<Seat>::try_from(ai)?;
                    seat.dealt = true;
                    seat.drawer = books.round.drawers[i];
                    seat.exit(&crate::ID)?;
                }
                books.phase = Phase::Open;
                books.start_slot = slot + COUNTDOWN_SLOTS;
            }
            Phase::Open => {
                let Some(now) = books.running()? else { return Ok(()) };
                books.round.advance(now);
                if books.round.is_shut() {
                    books.phase = Phase::Shut;
                    books.done_slot = slot;
                }
            }
            _ => return Ok(()),
        }
        ctx.accounts.table.publish(&ctx.accounts.books);
        Ok(())
    }

    /// The button. Touches only private accounts, so nobody sees it happen.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        let books = &mut ctx.accounts.books;
        let seat = &mut ctx.accounts.seat;
        let i = seat.index as usize;
        require!(books.players[i] == ctx.accounts.player.key(), Oops::NotYourSeat);
        if books.phase == Phase::Shut {
            seat.late = seat.exit == NEVER;
            return Ok(());
        }
        let now = books.running()?.ok_or(Oops::TooEarly)?;
        // Being too late is recorded in the private seat, not as a failure.
        match books.round.withdraw(i, now) {
            Ok(()) => seat.exit = now,
            Err(_) => seat.late = seat.exit == NEVER,
        }
        Ok(())
    }

    /// Shout SAFE or RUN to the whole table. True or not.
    pub fn shout(ctx: Context<Shout>, index: u8, run: bool) -> Result<()> {
        let books = &mut ctx.accounts.books;
        let i = index as usize;
        require!(
            i < books.humans as usize && books.players[i] == ctx.accounts.player.key(),
            Oops::NotYourSeat
        );
        let now = books.running()?.ok_or(Oops::TooEarly)?;
        books.round.shout(i, run, now).map_err(|_| Oops::CannotShout)?;
        ctx.accounts.table.publish(&ctx.accounts.books);
        Ok(())
    }

    /// Clear the temporary accounts and send `Books` home to Solana. Does
    /// nothing until the result has been on show for a moment.
    pub fn settle<'info>(ctx: Context<'info, Settle<'info>>) -> Result<()> {
        let slot = Clock::get()?.slot;
        {
            let books = &ctx.accounts.books;
            let over = matches!(books.phase, Phase::Shut | Phase::Void);
            if !over || slot < books.done_slot + SHOWN_SLOTS {
                return Ok(());
            }
        }
        let id = ctx.accounts.books.id.to_le_bytes();
        let humans = ctx.accounts.books.humans as usize;
        ctx.accounts.books.phase = Phase::Settled;
        // Write the final state now: after the undelegation it would be too late.
        ctx.accounts.books.exit(&crate::ID)?;

        let books_ai = ctx.accounts.books.to_account_info();
        let vault_ai = ctx.accounts.rent_vault.to_account_info();
        let magic_ai = ctx.accounts.magic_program.to_account_info();
        let permissions_ai = ctx.accounts.permission_program.to_account_info();
        let books_seeds: &[&[u8]] = &[BOOKS, &id, &[ctx.accounts.books.bump]];

        require!(ctx.remaining_accounts.len() >= 2 * humans, Oops::WrongAccounts);
        for i in 0..humans {
            let seat = &ctx.remaining_accounts[2 * i];
            let index = [i as u8];
            let (key, bump) = Pubkey::find_program_address(&[SEAT, &id, &index], &crate::ID);
            require!(seat.key() == key, Oops::WrongAccounts);
            let bump = [bump];
            CloseEphemeralPermissionCpi {
                payer: books_ai.clone(),
                authority: seat.clone(),
                permissioned_account: seat.clone(),
                permission: ctx.remaining_accounts[2 * i + 1].clone(),
                vault: vault_ai.clone(),
                magic_program: magic_ai.clone(),
                permission_program: permissions_ai.clone(),
                authority_is_signer: false,
            }
            .invoke_signed(&[books_seeds, &[SEAT, &id, &index, &bump]])?;
            EphemeralAccount::new(&books_ai, seat, &vault_ai)
                .with_signer_seeds(&[books_seeds])
                .close()?;
        }
        EphemeralAccount::new(&books_ai, &ctx.accounts.table.to_account_info(), &vault_ai)
            .with_signer_seeds(&[books_seeds])
            .close()?;
        hydra::cancel(
            &books_ai,
            &ctx.accounts.crank.to_account_info(),
            &books_ai,
            &vault_ai,
            &magic_ai,
            &[books_seeds],
        )?;
        CloseEphemeralPermissionCpi {
            payer: books_ai.clone(),
            authority: books_ai.clone(),
            permissioned_account: books_ai.clone(),
            permission: ctx.accounts.books_permission.to_account_info(),
            vault: vault_ai,
            magic_program: magic_ai.clone(),
            permission_program: permissions_ai,
            authority_is_signer: false,
        }
        .invoke_signed(&[books_seeds])?;
        // Ask Solana to pay the winners the moment `Books` lands there.
        let books = &ctx.accounts.books;
        let mut accounts = vec![
            to(base_pda(VAULT, &id)),
            to(base_pda(CASH, &id)),
            to(books.key()),
            to(Pubkey::find_program_address(&[TILL], &crate::ID).0),
            to(books.rent_payer),
            ShortAccountMeta { pubkey: Token::id(), is_writable: false },
        ];
        let mint = Pubkey::find_program_address(&[MINT], &crate::ID).0;
        for wallet in &books.wallets[..humans] {
            accounts.push(to(get_associated_token_address(wallet, &mint)));
        }
        let payout = CallHandler {
            args: ActionArgs::new(instruction::Payout {}.data()),
            compute_units: PAYOUT_UNITS,
            escrow_authority: books_ai.clone(),
            destination_program: crate::ID,
            accounts,
        };
        MagicIntentBundleBuilder::new(
            books_ai.clone(),
            ctx.accounts.magic_context.to_account_info(),
            magic_ai,
        )
        .magic_fee_vault(ctx.accounts.fee_vault.to_account_info())
        .commit_and_undelegate(&[books_ai])
        .add_post_undelegate_actions([payout])
        .build_and_invoke_signed(&[books_seeds])?;
        Ok(())
    }
}

fn seat_key(id: &[u8; 8], i: usize) -> Pubkey {
    Pubkey::find_program_address(&[SEAT, id, &[i as u8]], &crate::ID).0
}

fn base_pda(seed: &[u8], id: &[u8; 8]) -> Pubkey {
    Pubkey::find_program_address(&[seed, id], &crate::ID).0
}

fn to(pubkey: Pubkey) -> ShortAccountMeta {
    ShortAccountMeta { pubkey, is_writable: true }
}

fn hydra_id() -> Pubkey {
    Pubkey::new_from_array(hydra_api::ephemeral::ID.to_bytes())
}

/// Where the rollup's validator collects fees for this commit.
fn fee_vault_key() -> Pubkey {
    ephemeral_rollups_sdk::pda::magic_fee_vault_pda_from_validator(&TEE_VALIDATOR)
}

/// Send each human's share to their registered wallet's own token account, and
/// everything else back to the till. Then close the vault. A player who has shut
/// or given away that account forfeits, so nobody can hold up the others' money.
fn pay<'info>(
    vault: &Account<'info, Vault>,
    cash: &Account<'info, TokenAccount>,
    till: &Account<'info, TokenAccount>,
    rent_payer: &AccountInfo<'info>,
    token_program: &Program<'info, Token>,
    purses: &'info [AccountInfo<'info>],
    shares: [u64; SEATS],
) -> Result<()> {
    let id = vault.id.to_le_bytes();
    let seeds: &[&[&[u8]]] = &[&[VAULT, &id, &[vault.bump]]];
    let send = |to: AccountInfo<'info>, amount: u64| {
        token::transfer(
            CpiContext::new_with_signer(
                token_program.key(),
                Transfer {
                    from: cash.to_account_info(),
                    to,
                    authority: vault.to_account_info(),
                },
                seeds,
            ),
            amount,
        )
    };
    let humans = vault.seated as usize;
    require!(purses.len() >= humans, Oops::WrongAccounts);
    let mut left = cash.amount;
    for i in 0..humans {
        if shares[i] == 0 {
            continue;
        }
        let wallet = &vault.wallets[i];
        require!(
            purses[i].key() == get_associated_token_address(wallet, &cash.mint),
            Oops::WrongAccounts
        );
        if Account::<TokenAccount>::try_from(&purses[i]).is_ok_and(|p| p.owner == *wallet) {
            send(purses[i].clone(), shares[i])?;
            left -= shares[i];
        }
    }
    if left > 0 {
        send(till.to_account_info(), left)?;
    }
    token::close_account(CpiContext::new_with_signer(
        token_program.key(),
        CloseAccount {
            account: cash.to_account_info(),
            destination: rent_payer.clone(),
            authority: vault.to_account_info(),
        },
        seeds,
    ))
}

#[derive(Accounts)]
pub struct InitHouse<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: signs for the mint and the till, holds no data.
    #[account(seeds = [HOUSE], bump)]
    pub house: UncheckedAccount<'info>,
    #[account(init, payer = payer, seeds = [MINT], bump, mint::decimals = 2, mint::authority = house)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(init, payer = payer, seeds = [TILL], bump, token::mint = mint, token::authority = house)]
    pub till: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: any wallet may be topped up.
    pub owner: UncheckedAccount<'info>,
    #[account(init_if_needed, payer = payer, associated_token::mint = mint, associated_token::authority = owner)]
    pub purse: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [MINT], bump)]
    pub mint: Box<Account<'info, Mint>>,
    /// CHECK: mint authority.
    #[account(seeds = [HOUSE], bump)]
    pub house: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct Open<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub host: Signer<'info>,
    #[account(init, payer = payer, space = Vault::SPACE, seeds = [VAULT, &id.to_le_bytes()], bump)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(init, payer = payer, seeds = [CASH, &id.to_le_bytes()], bump, token::mint = mint, token::authority = vault)]
    pub cash: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = payer, space = Books::SPACE, seeds = [BOOKS, &id.to_le_bytes()], bump)]
    pub books: Box<Account<'info, Books>>,
    #[account(seeds = [MINT], bump)]
    pub mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Join<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [VAULT, &vault.id.to_le_bytes()], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut, seeds = [CASH, &vault.id.to_le_bytes()], bump = vault.cash_bump)]
    pub cash: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub purse: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Lock<'info> {
    pub caller: Signer<'info>,
    #[account(mut, seeds = [VAULT, &vault.id.to_le_bytes()], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut, seeds = [CASH, &vault.id.to_le_bytes()], bump = vault.cash_bump)]
    pub cash: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [BOOKS, &vault.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    #[account(mut, seeds = [TILL], bump)]
    pub till: Box<Account<'info, TokenAccount>>,
    /// CHECK: till authority.
    #[account(seeds = [HOUSE], bump)]
    pub house: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[delegate]
#[derive(Accounts)]
#[instruction(id: u64)]
pub struct SendIn<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: checked in the handler, then handed to the delegation program.
    #[account(mut, del, owner = crate::ID, seeds = [BOOKS, &id.to_le_bytes()], bump)]
    pub books: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Payout<'info> {
    #[account(mut, close = rent_payer, seeds = [VAULT, &vault.id.to_le_bytes()], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut, seeds = [CASH, &vault.id.to_le_bytes()], bump = vault.cash_bump)]
    pub cash: Box<Account<'info, TokenAccount>>,
    #[account(mut, close = rent_payer, seeds = [BOOKS, &vault.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    #[account(mut, seeds = [TILL], bump)]
    pub till: Box<Account<'info, TokenAccount>>,
    /// CHECK: whoever paid the rent gets it back.
    #[account(mut, address = vault.rent_payer)]
    pub rent_payer: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    pub caller: Signer<'info>,
    #[account(mut, close = rent_payer, seeds = [VAULT, &vault.id.to_le_bytes()], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut, seeds = [CASH, &vault.id.to_le_bytes()], bump = vault.cash_bump)]
    pub cash: Box<Account<'info, TokenAccount>>,
    /// CHECK: only looked at, to see whether the result is home.
    #[account(seeds = [BOOKS, &vault.id.to_le_bytes()], bump)]
    pub books: UncheckedAccount<'info>,
    #[account(mut, seeds = [TILL], bump)]
    pub till: Box<Account<'info, TokenAccount>>,
    /// CHECK: whoever paid the rent gets it back.
    #[account(mut, address = vault.rent_payer)]
    pub rent_payer: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Sweep<'info> {
    #[account(mut, close = rent_payer, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    /// CHECK: must be gone already.
    #[account(seeds = [VAULT, &books.id.to_le_bytes()], bump)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: whoever paid the rent gets it back.
    #[account(mut, address = books.rent_payer)]
    pub rent_payer: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Seal<'info> {
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    /// CHECK: created here by the permission program.
    #[account(mut)]
    pub books_permission: UncheckedAccount<'info>,
    /// CHECK: created here.
    #[account(mut, seeds = [TABLE, &books.id.to_le_bytes()], bump)]
    pub table: UncheckedAccount<'info>,
    /// CHECK: created here by Hydra; address checked in the handler.
    #[account(mut)]
    pub crank: UncheckedAccount<'info>,
    /// CHECK: holds rent for temporary accounts.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub rent_vault: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = PERMISSION_PROGRAM_ID)]
    pub permission_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = hydra_id())]
    pub hydra_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct TakeSeat<'info> {
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    /// CHECK: created here.
    #[account(mut, seeds = [SEAT, &books.id.to_le_bytes(), &[index]], bump)]
    pub seat: UncheckedAccount<'info>,
    /// CHECK: created here by the permission program.
    #[account(mut)]
    pub seat_permission: UncheckedAccount<'info>,
    /// CHECK: holds rent for temporary accounts.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub rent_vault: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = PERMISSION_PROGRAM_ID)]
    pub permission_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Deal<'info> {
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    /// CHECK: the rollup's oracle queue.
    #[account(mut, address = DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
    /// CHECK: proves the request came from this program.
    #[account(address = Pubkey::new_from_array(VRF_IDENTITY.0))]
    pub program_identity: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = VRF_PROGRAM_ID)]
    pub vrf_program: UncheckedAccount<'info>,
    /// CHECK: slot hashes sysvar.
    #[account(address = ephemeral_rollups_sdk::vrf::compat::slot_hashes::ID)]
    pub slot_hashes: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct OnDeal<'info> {
    #[account(mut)]
    pub books: Box<Account<'info, Books>>,
}

#[derive(Accounts)]
pub struct Tick<'info> {
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    #[account(mut, seeds = [TABLE, &books.id.to_le_bytes()], bump = table.bump)]
    pub table: Box<Account<'info, Table>>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    #[account(mut, seeds = [SEAT, &books.id.to_le_bytes(), &[seat.index]], bump = seat.bump)]
    pub seat: Box<Account<'info, Seat>>,
}

#[derive(Accounts)]
pub struct Shout<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    #[account(mut, seeds = [TABLE, &books.id.to_le_bytes()], bump = table.bump)]
    pub table: Box<Account<'info, Table>>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut, seeds = [BOOKS, &books.id.to_le_bytes()], bump = books.bump)]
    pub books: Box<Account<'info, Books>>,
    /// CHECK: closed here.
    #[account(mut, seeds = [TABLE, &books.id.to_le_bytes()], bump)]
    pub table: UncheckedAccount<'info>,
    /// CHECK: closed here by the permission program.
    #[account(mut)]
    pub books_permission: UncheckedAccount<'info>,
    /// CHECK: cancelled here.
    #[account(mut, address = books.crank)]
    pub crank: UncheckedAccount<'info>,
    /// CHECK: holds rent for temporary accounts.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub rent_vault: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(mut, address = MAGIC_CONTEXT_ID)]
    pub magic_context: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(mut, address = fee_vault_key())]
    pub fee_vault: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = PERMISSION_PROGRAM_ID)]
    pub permission_program: UncheckedAccount<'info>,
    /// CHECK: address checked.
    #[account(address = hydra_id())]
    pub hydra_program: UncheckedAccount<'info>,
}
