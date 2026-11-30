// Exposure provenance for payload a reader is shown (bc#161). Ported from the #162 candidate (452c5433, #154's
// delta d27b5206): only PayloadSource and payloadSource, which the S1 exposure ledger records. The host-owned
// exposure port (ExposurePort, fencePayloadExposure) stays with #162.
import { createHash } from "node:crypto";
import type { HeardFrame, Tuple } from "./records.ts";

export type PayloadSource = {
  item: Tuple;
  idem: string;
  root: Tuple | null;
  hop: number;
  class: string;
  scope: string | null;
  lens: number | null;
  station: string;
  principal: string | null;
  stream: string;
  stateKey: string | null;
  flags: HeardFrame["flags"];
  times: HeardFrame["times"];
  sourceBody: { ctype: string | number; size: number; sha256: string; textSha256: string | null } | null;
  bodyRef: HeardFrame["body_ref"];
  /** Hash the exact rendered entry, including its host banner and defanged payload. */
  renderedSha256: string;
  renderedBytes: number;
  receiver: { run: string; source: "live" | "snapshot"; journalSequence: number | null; recordSequence: number | null };
};

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Take provenance from the verified frame owner at selection, never from rendered text. */
export function payloadSource(
  frame: HeardFrame,
  rendered: string,
  receiver: PayloadSource["receiver"],
): PayloadSource {
  return {
    item: { key_id: frame.key_id, epoch: frame.epoch, stream_id: frame.stream_id, seq: frame.seq },
    idem: frame.idem,
    root: frame.root === null ? null : { ...frame.root },
    hop: frame.hop,
    class: frame.class,
    scope: frame.scope,
    lens: frame.lens,
    station: frame.station,
    principal: frame.principal,
    stream: frame.stream,
    stateKey: frame.state_key,
    flags: { ...frame.flags },
    times: { ...frame.times },
    sourceBody: frame.body === null ? null : {
      ctype: frame.body.ctype, size: frame.body.size, sha256: frame.body.sha256,
      textSha256: frame.body.text === undefined ? null : sha256(frame.body.text),
    },
    bodyRef: frame.body_ref === null ? null : { ...frame.body_ref },
    renderedSha256: sha256(rendered),
    renderedBytes: Buffer.byteLength(rendered),
    receiver: { ...receiver },
  };
}
