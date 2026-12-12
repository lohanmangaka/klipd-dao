// Advance only the disposable local Hardhat network created by deploy-local.js.
import fs from "node:fs";
import assert from "node:assert/strict";
import {keccak256,formatUnits} from "ethers";
import {localChain,at,mine,intent,empty,signRound,jump,day,usd,klip} from "./chain.js";

const chain=await localChain(true);
try {
  const {provider,users}=chain;
  const state=JSON.parse(fs.readFileSync("deployments/local.json","utf8"));
  if (!(await provider.send("web3_clientVersion",[])).toLowerCase().includes("hardhat")) throw Error("Hardhat only");
  for(const [name,c] of Object.entries(state.deployed)) {
    if (keccak256(await provider.getCode(c.address))!==c.codeHash) throw Error("Network reset or code mismatch at "+name);
  }
  const [sponsor,creator,agency,buyer,keeper]=users;
  const bind=(name,abi=name)=>at(abi,state.deployed[name].address,sponsor);
  const usdc=bind("MockUSDC"),dao=bind("KlipdDAO"),token=bind("KLIPD"),lock=bind("VoteLock");
  const receipt=bind("receipt","RoundVault"),support=bind("support","RoundVault");
  if(await receipt.registered() || await support.registered()) throw Error("Rounds already used. Run npm run local again.");
  const gas = {};
  async function send(label,tx) {
    const result=await mine(tx);
    gas[label]=Number(result.gasUsed);
    console.log(label,result.hash);
  }
  const order=intent(creator.address,await receipt.terms(),1,agency.address,2000);
  const agencySignature=await signRound(agency,receipt,"Entry",order);
  const acceptance=await signRound(sponsor,receipt,"Entry",order);
  await send("Accepted edit",receipt.connect(creator).register(order,"0x",agencySignature,[],empty,acceptance));
  const campaign=intent(creator.address,await support.terms(),2);
  await send("Support entry",support.connect(creator).register(campaign,"0x","0x",[],empty,"0x"));
  await mine(usdc.connect(buyer).approve(support.target,usd(300)));
  await send("Attributed support",support.connect(buyer).support(1,usd(300)));
  await jump(provider,Number((await support.entry(1)).start)+30*day);
  await send("Match settlement",support.connect(keeper).finish(1));
  assert.equal(await receipt.earned(),usd(100));
  assert.equal(await support.earned(),usd(60));
  assert.equal(await receipt.creditOf(agency.address),usd(20));
  for(const [label,vault] of [["receipt",receipt],["support",support]]) {
    await send(label+" closure",vault.connect(keeper).close());
    const amount=await vault.rebate();
    const cost=amount*(await vault.fees()).quote;
    await mine(token.approve(vault.target,cost));
    await send(label+" burn",vault.redeemDiscount(amount,cost));
    for(const who of [sponsor.address,agency.address,creator.address,keeper.address,dao.target]) {
      const value=await vault.creditOf(who);
      if(value>0n) {
        console.log(label,who,formatUnits(value,6),"mock USDC");
        await mine(vault.connect(keeper).withdrawFor(who));
      }
    }
    assert.equal(await vault.ledger(),0n);
    assert.equal(await usdc.balanceOf(vault.target),0n);
  }
  const balance=await usdc.balanceOf(dao.target);
  assert.equal(balance,usd("6.4"));
  await mine(token.approve(lock.target,klip(3000000)));
  await send("Lock",lock.deposit(klip(3000000)));
  const pos=await lock.count();
  await mine(lock.delegate(sponsor.address));
  await jump(provider,(await lock.positions(pos)).ready);
  await mine(lock.activate(pos));
  await send("Grant proposal",dao.propose({action:0,recipient:keeper.address,amount:usd("0.5"),
    next:{gross:0,discount:0,quote:0},description:keccak256(new TextEncoder().encode("Local maintenance grant"))}));
  const pid=await dao.count();
  const p=await dao.proposals(pid);
  await jump(provider,Number(p.snapshot)+1);
  await send("Vote",dao.vote(pid,1));
  await jump(provider,p.end);
  await send("Queue",dao.connect(keeper).queue(pid));
  await jump(provider,(await dao.proposals(pid)).eta);
  await send("Permissionless execution",dao.connect(keeper).execute(pid));
  assert.equal(await usdc.balanceOf(dao.target),balance-usd("0.5"));
  console.log("Settlement and governance verified. Execution gas only.");
  console.table(gas);
} finally {await chain.stop();}
