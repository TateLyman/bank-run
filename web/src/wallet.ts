// Wallet Standard, the small part we need: ask an installed wallet for its
// address. Nothing here can request a signature.
type Standard = { name: string; icon: string; chains: readonly string[]; features: Record<string, { connect?: () => Promise<{ accounts: { address: string }[] }> }> };
export type Wallet = { name: string; icon: string; connect: () => Promise<string> };

const found = new Set<Standard>();
const register = (...wallets: Standard[]) => { wallets.forEach((w) => found.add(w)); return () => wallets.forEach((w) => found.delete(w)); };
const api = Object.freeze({ register });

export function findWallets(): Wallet[] {
  addEventListener("wallet-standard:register-wallet", (e) => (e as CustomEvent<(a: typeof api) => void>).detail(api));
  dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
  return [...found]
    .filter((w) => w.chains.some((c) => c.startsWith("solana:")) && w.features["standard:connect"]?.connect)
    .map((w) => ({
      name: w.name, icon: w.icon,
      connect: async () => {
        const { accounts } = await w.features["standard:connect"].connect!();
        if (!accounts[0]) throw new Error("no account");
        return accounts[0].address;
      },
    }));
}
