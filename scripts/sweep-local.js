import fs from "node:fs";
import {keccak256} from "ethers";
import {localChain,at} from "./chain.js";
import {sweep} from "./keeper.js";

const chain=await localChain(true);
try {
  const state=JSON.parse(fs.readFileSync("deployments/local.json","utf8"));
  const keeper=chain.users[4];
  if (state.chainId!==31337 || state.accounts[4]!==keeper.address) throw Error("Local account mismatch");
  for (const [name,c] of Object.entries(state.deployed)) {
    if (keccak256(await chain.provider.getCode(c.address))!==c.codeHash)
      throw Error("Network reset or code mismatch at "+name);
  }
  const bind=name=>at(name,state.deployed[name].address,keeper);
  const result=await sweep({...chain,keeper,factory:bind("RoundFactory"),court:bind("ReviewCourt"),
    orders:bind("ProofOrders")});
  console.log("Checked through block",result.asOfBlock);
  console.table(result.actions);
  if (result.failed.length) {
    console.table(result.failed);
    process.exitCode=1;
  }
} finally {await chain.stop();}
