#!/usr/bin/env bash
# Build, upgrade on devnet, then wait until the private rollup runs the new code.
#   KEYS=dir/with/sponsor.json+program.json tools/deploy.sh [wait]
set -euo pipefail
cd "$(dirname "$0")/.."
RPC=https://rpc.magicblock.app/devnet
TEE=https://devnet-tee.magicblock.app
if [ "${1:-}" != wait ]; then
(cd programs/bank-run && cargo build-sbf --tools-version v1.57 --arch v3)
readelf -h target/deploy/bank_run.so | grep -q 'Flags: *0x3' || { echo "wrong binary version"; exit 1; }
solana program deploy target/deploy/bank_run.so --program-id "$KEYS/program.json" -k "$KEYS/sponsor.json" \
  --upgrade-authority "$KEYS/sponsor.json" -u $RPC --use-rpc --max-sign-attempts 20
fi
# The rollup executes its own copy, kept at the program address. A matching
# deployment slot is not proof; only finding our exact bytes in that copy is.
PROGRAM=$(solana-keygen pubkey "$KEYS/program.json")
for n in $(seq 120); do
  if curl -s -m 30 $TEE -H 'content-type: application/json' \
    -d '{"jsonrpc":"2.0","id":1,"method":"getAccountInfo","params":["'"$PROGRAM"'",{"encoding":"base64"}]}' |
    python3 -c 'import sys,json,base64; v=json.load(sys.stdin)["result"]["value"]; so=open("target/deploy/bank_run.so","rb").read(); sys.exit(0 if v and so in base64.b64decode(v["data"][0]) else 1)'
  then echo "The rollup runs this exact binary (check $n)"; exit 0; fi
  sleep 5
done
echo "The rollup still runs an older binary"; exit 2
