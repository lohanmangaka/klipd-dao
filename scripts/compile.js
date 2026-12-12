import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const sources = {};
function collect(name) {
  if (Object.hasOwn(sources, name)) return;
  const content = fs.readFileSync(name.startsWith("@") ? "node_modules/" + name : name, "utf8");
  sources[name] = { content };
  for (const [, spec] of content.matchAll(/^import\s+(?:[^;]+?from\s+)?["']([^"']+)["'];/gm)) {
    collect(spec.startsWith(".") ? path.posix.join(path.posix.dirname(name), spec) : spec);
  }
}

for (const file of fs.readdirSync("contracts", { recursive: true }).sort()) {
  if (file.endsWith(".sol")) collect("contracts/" + file);
}
const settings = {
  optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: "cancun",
  outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "storageLayout"] } }
};
const input = JSON.stringify({ language: "Solidity", sources, settings });
let output;
if (process.env.KLIPD_SOLC) {
  const file = process.env.KLIPD_SOLC;
  const digest = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  if (digest !== "9dbfa9fe45407d5a0c73a844b0afbc69d5c70ff42867f0334b024218580200e6") {
    throw Error("Only the pinned Solidity 0.8.39 linux-arm64 binary is supported here");
  }
  output = JSON.parse(execFileSync(file, ["--standard-json"], { input, maxBuffer: 64*1024*1024 }));
} else {
  const { default: solc } = await import("solc");
  if (!solc.version().startsWith("0.8.39+commit.ce47f2c8")) throw Error(solc.version());
  output = JSON.parse(solc.compile(input));
}
for (const error of output.errors ?? []) {
  // OZ 5.6 uses identifiers that will become reserved in 0.9. Pin 0.8 and
  // surface every other compiler diagnostic, including all first-party ones.
  if (error.severity === "warning" && error.sourceLocation?.file.startsWith("@openzeppelin/")
      && error.message.includes("promoted to keyword")) continue;
  console.error(error.formattedMessage);
}
if (output.errors?.some(e => e.severity === "error")) process.exit(1);
fs.mkdirSync("build", {recursive:true});
const compiled = {};
for (const [file, items] of Object.entries(output.contracts)) {
  if (!file.startsWith("contracts/")) continue;
  for (const [name, item] of Object.entries(items)) {
    const code = item.evm.bytecode.object;
    const bytes = item.evm.deployedBytecode.object.length / 2;
    if (!code) continue;
    if (compiled[name] || bytes > 24576 || code.length/2 > 49152) throw Error("Size or name violation: " + name);
    console.log(name, bytes, "runtime bytes");
    compiled[name] = {file, abi:item.abi, bytecode:"0x"+code, runtimeBytes:bytes};
  }
}
fs.writeFileSync("build/standard-input.json", input);
fs.writeFileSync("build/contracts.json", JSON.stringify(compiled));
