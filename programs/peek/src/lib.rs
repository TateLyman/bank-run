//! Not part of the game. This is the hostile program in our privacy test: it
//! takes an account it has no business with and tries to log and return it.
use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult, log::sol_log_data,
    program::set_return_data, pubkey::Pubkey,
};

entrypoint!(peek);

fn peek(_: &Pubkey, accounts: &[AccountInfo], _: &[u8]) -> ProgramResult {
    let data = accounts[0].try_borrow_data()?;
    sol_log_data(&[&data]);
    set_return_data(&data[..data.len().min(1024)]);
    Ok(())
}
