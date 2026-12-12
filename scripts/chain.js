// Local Hardhat tooling only. The accounts belong to a disposable chain.
import { BrowserProvider, Contract, ContractFactory, JsonRpcProvider, Wallet, parseUnits,
  ZeroAddress, ZeroHash, AbiCoder, keccak256, id, concat } from "ethers";
import fs from "node:fs";
import {randomBytes} from "node:crypto";

export const artifacts = JSON.parse(fs.readFileSync("build/contracts.json", "utf8"));
export const abi = AbiCoder.defaultAbiCoder();
export const usd = x => parseUnits(String(x), 6);
export const klip = x => parseUnits(String(x), 18);
export const day = 86400;
export const empty = {published:0, observed:0, expiry:0, units:0, valid:false, evidence:ZeroHash, worker:ZeroAddress};
export const hashAccount = addr => keccak256(abi.encode(["address"],[addr]));

export async function localChain(persistent=false) {
  let connection, provider;
  if (persistent) {
    provider = new JsonRpcProvider("http://127.0.0.1:8545", undefined, {cacheTimeout:-1,pollingInterval:50});
  } else {
    const {network} = await import("hardhat");
    connection = await network.create("hardhat");
    provider = new BrowserProvider(connection.provider, undefined, {cacheTimeout:-1,pollingInterval:25});
  }
  if ((await provider.getNetwork()).chainId !== 31337n) throw Error("Requires a private local Hardhat chain");
  const users = (await provider.listAccounts()).slice(0,10);
  if (users.length < 10) throw Error("Missing local test signers");
  const stop = async () => {provider.destroy(); await connection?.close();};
  return {users,provider,stop};
}

export async function mine(tx) {
  const res = await tx;
  const receipt = await res.wait();
  if (receipt.status !== 1) throw Error("Reverted transaction");
  return receipt;
}

export async function deploy(name,signer,...args) {
  const {abi,bytecode} = artifacts[name];
  const contract = await new ContractFactory(abi,bytecode,signer).deploy(...args);
  await contract.waitForDeployment();
  return contract;
}
export const at = (name,addr,signer) => new Contract(addr,artifacts[name].abi,signer);

export async function stack(chain) {
  const {users} = chain;
  const [sponsor,creator,agency,buyer,keeper,challenger] = users;
  const usdc = await deploy("MockUSDC",sponsor);
  // Synthetic allocations for testing only. No token sales or deployer privileges.
  const token = await deploy("KLIPD",sponsor,users.slice(0,5).map(u=>u.address),
    [30,25,20,15,10].map(p=>klip(p*1_000_000)));
  const dao = await deploy("KlipdDAO",sponsor,token.target,usdc.target);
  const lock = at("VoteLock",await dao.votes(),sponsor);
  const factory = await deploy("RoundFactory",sponsor,dao.target);
  const court = at("ReviewCourt",await factory.court(),sponsor);
  const orders = await deploy("ProofOrders",sponsor,factory.target);
  for (const u of users.slice(0,6)) await mine(usdc.mint(u.address,usd(50000)));
  return {...chain,sponsor,creator,agency,buyer,keeper,challenger,usdc,token,dao,lock,factory,court,orders};
}

export const now = async provider => Number((await provider.getBlock("latest")).timestamp);
export async function jump(provider,time) {
  await provider.send("evm_setNextBlockTimestamp",[Number(time)]);
  await provider.send("evm_mine",[]);
}
export function terms(stamp, extra={}) {
  return {
    series:id("demo-series"),brief:id("demo-brief"),policy:id("demo-policy"),
    inviteRoot:ZeroHash,mode:0,pool:false,advance:false,exclusive:false,open:stamp,
    close:stamp+5*day,seats:2,accountLimit:2,agencyLimit:2,commission:2000,matchBps:0,
    budget:usd(200),cap:usd(100),delivery:usd(100),rate:0,minimum:0,maxWeight:0,
    bond:usd(2),tipDelivery:usd("0.05"),tipMeasure:0,tipAllocate:0,...extra,
  };
}
export function rules(extra={}) {
  return {
    adapter:ZeroAddress,codehash:ZeroHash,operators:Array(5).fill(ZeroAddress),panel:Array(12).fill(ZeroAddress),
    challengeBond:0,initialFee:0,appealFee:0,deliveryReasons:0,bonusReasons:0,...extra,
  };
}

export const keySign = (wallet,digest) => wallet.signingKey.sign(digest).serialized;
export function signedData(keys,digest) {
  return concat([...keys].sort((a,b)=>a.address.toLowerCase().localeCompare(b.address.toLowerCase()))
    .map(k=>keySign(k,digest)));
}
export async function openRound(ctx,extra={},rulesExtra={},keys=[],salt=id("round")) {
  const {provider,sponsor,usdc,factory,court} = ctx;
  const t=terms(await now(provider),extra);
  const r=rules(rulesExtra);
  const [hash,funding,predicted]=await factory.preview(sponsor.address,t,r,salt);
  const consent=await court.consentDigest(hash);
  await mine(usdc.approve(factory.target,funding));
  const receipt=await mine(factory.createRound(t,r,salt,hash,funding,keys.map(k=>keySign(k,consent))));
  const vault=at("RoundVault",predicted,sponsor);
  if(await vault.termsHash()!==hash) throw Error("Unexpected terms");
  return {vault,t,r,hash,funding,receipt};
}

export function intent(creator,t,nonce=1,agency=ZeroAddress,cut=0,booking=0) {
  return {
    route:{creator,agency,cut,account:hashAccount(creator)},
    post:id("post-"+nonce),artifact:id("edit-"+nonce),booking,nonce,expiry:t.close,
  };
}

const fields = {
  Entry: "bytes32 termsHash,address creator,address agency,uint16 cut,bytes32 account,bytes32 post,bytes32 artifact,uint256 booking,uint256 nonce,uint48 expiry",
  Booking: "bytes32 termsHash,address creator,address agency,uint16 cut,bytes32 account,address payer,uint256 nonce,uint48 expiry",
  Assignment: "bytes32 termsHash,uint256 id,address buyer,uint96 price,uint96 maxNet,uint256 nonce,uint48 expiry",
  Observation: "bytes32 termsHash,bytes32 context,uint48 published,uint48 observed,uint48 expiry,uint64 units,bool valid,bytes32 evidence,address worker",
};
export async function signRound(signer,vault,type,data) {
  const domain = {name:"Klipd Round",version:"1",chainId:31337,verifyingContract:vault.target};
  const spec = fields[type].split(",").map(s=>{const [type,name]=s.split(" ");return {type,name};});
  const value = {termsHash:await vault.termsHash(), ...data.route, ...data};
  return signer.signTypedData(domain,{[type]:spec},value);
}

export async function admission(ctx, round, command, keys, booking=false) {
  const {vault}=round;
  const stamp=await now(ctx.provider);
  const f={...empty,published:booking?0:stamp,observed:stamp,expiry:stamp+day,valid:true,evidence:id("admission")};
  const context=booking?await vault.bookingDigest(command.route,command.payer,command.nonce,command.expiry):
    await vault.intentDigest(command);
  const digest=await vault.factDigest(context,f);
  return [f,keys?signedData(keys,digest):digest];
}

export async function measure(ctx,vault,index,keys,units,worker=ctx.keeper.address) {
  const e=await vault.entry(index);
  const f={published:e.published,observed:e.start+30n*BigInt(day),expiry:e.start+33n*BigInt(day),
    units,valid:true,evidence:id("report-"+units),worker};
  const digest=await vault.factDigest(await vault.reportContext(index),f);
  return [f,keys?signedData(keys,digest):digest];
}

export function testKeys(n) {
  return Array.from({length:n},()=>new Wallet("0x"+randomBytes(32).toString("hex")));
}
