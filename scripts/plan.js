// Offline CREATE plan. No RPC requests, secret inputs, signing, or broadcasting.
import fs from "node:fs";
import {ContractFactory, getAddress, getCreateAddress, keccak256, parseUnits, ZeroAddress} from "ethers";
import {pathToFileURL} from "node:url";

const assets = new Map([
  [84532, "0x036CbD53842c5426634e7929541eC2318f3dCF7e"],
  [8453, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
]);

export async function plan({chainId,deployer,nonce,allocations}) {
  if (!assets.has(chainId) || !Number.isSafeInteger(nonce) || nonce<0 || nonce>Number.MAX_SAFE_INTEGER-4)
    throw Error("Specify Base Sepolia or Base with an exact nonnegative sender nonce");
  const from=getAddress(deployer),usdc=getAddress(assets.get(chainId));
  if (from===ZeroAddress)throw Error("Invalid deployer");
  if(!Array.isArray(allocations)||!allocations.length||allocations.length>256)throw Error("Invalid allocation list");
  const recipients=allocations.map(a=>getAddress(a.recipient));
  const amounts=allocations.map(a=>parseUnits(a.tokens,18));
  if(new Set(recipients).size!==recipients.length||recipients.includes(ZeroAddress)||
     amounts.some(a=>a<=0n)||amounts.reduce((a,b)=>a+b,0n)!==parseUnits("100000000",18)) {
    throw Error("Use distinct valid recipients and exactly 100000000 KLIPD in whole-token decimal strings");
  }
  const compiled=JSON.parse(fs.readFileSync("build/contracts.json","utf8"));
  const transactions=[];
  async function add(name,...args) {
    const {abi,bytecode}=compiled[name];
    const {data}=await new ContractFactory(abi,bytecode).getDeployTransaction(...args);
    const address=getCreateAddress({from,nonce});
    if(recipients.includes(address)||(data.length-2)/2>49152)throw Error("Unsafe target or oversized creation data");
    transactions.push({name,address,initCodeHash:keccak256(data),request:{from,nonce,chainId,value:"0",data}});
    nonce++;
    return address;
  }
  const token=await add("KLIPD",recipients,amounts);
  const governor=await add("KlipdDAO",token,usdc);
  const factory=await add("RoundFactory",governor);
  await add("ProofOrders",factory);
  return {status:"UNSIGNED AND UNAUDITED",usdc,chainId,allocations,
    compilerInputHash:keccak256(fs.readFileSync("build/standard-input.json")),transactions};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if(process.argv.length!==3) throw Error("Usage: node scripts/plan.js PATH_TO_PUBLIC_ALLOCATION_JSON");
  const result=await plan(JSON.parse(fs.readFileSync(process.argv[2],"utf8")));
  const dest="build/unsigned-"+result.chainId+".json";
  fs.writeFileSync(dest,JSON.stringify(result,null,2)+"\n");
  console.log("Offline only. Nothing signed or sent. Review",dest);
}
