// Run by exposure-ledger.test.ts, never by the test glob: claim once with a writer that makes the durable write and
// then kills this process before the claim can resolve. argv: <state root> <binding> <claim request as JSON> <now>.
import { ExposureLedger, type ClaimRequest } from "../src/exposure-ledger.ts";
import { writeJsonAtomic } from "../src/store.ts";

const [root, binding, request, now] = process.argv.slice(2);
if (!root || !binding || !request || !now) throw new Error("usage: <root> <binding> <request json> <now>");
const ledger = new ExposureLedger(root, binding, {
  write: (path, value) => {
    writeJsonAtomic(path, value);
    process.stdout.write("written\n");
    process.kill(process.pid, "SIGKILL");
  },
});
ledger.load();
await ledger.claim(JSON.parse(request) as ClaimRequest, Number(now));
process.stdout.write("resolved\n");
