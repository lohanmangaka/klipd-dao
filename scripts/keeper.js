// Disposable Hardhat network only. Discover work from logs, then check current
// contract state before acting. No durable checkpoint is required for a restart.
import { ZeroAddress, ZeroHash } from "ethers";
import { at, mine } from "./chain.js";

async function* history(contract, event, first, last) {
  for (let start=first; start<=last; start+=1000) {
    yield* await contract.queryFilter(event,start,Math.min(start+999,last));
  }
}

export async function sweep({provider,keeper,factory,court,orders}, fromBlock=0) {
  if ((await provider.getNetwork()).chainId!==31337n || keeper.provider!==provider ||
      ![factory,court,orders].every(c=>c.runner.provider===provider) ||
      !(await provider.send("web3_clientVersion",[])).toLowerCase().includes("hardhat")) {
    throw Error("Requires the same disposable Hardhat network for all contracts and signers");
  }
  if (await factory.court()!==court.target ||
      await orders.factory()!==factory.target) throw Error("Unexpected registry");
  const head=await provider.getBlock("latest");
  if (!Number.isSafeInteger(fromBlock) || fromBlock<0 || fromBlock>head.number) throw Error("Invalid start block");
  const actions=[], failed=[];
  // Only transaction reverts are local to a job. Propagate RPC failures, bad
  // manifests and decoding errors so the operator can see an incomplete run.
  async function send(contract,method,arg) {
    const job={contract:contract.target,method,arg:String(arg??"")};
    try {
      const receipt=await mine(contract.connect(keeper)[method](...(arg===undefined?[]:[arg])));
      actions.push({...job,hash:receipt.hash,gas:Number(receipt.gasUsed)});
    } catch (err) {
      if (err.code!=="CALL_EXCEPTION" && !/execution reverted|VM Exception.*revert/i.test(err.message)) throw err;
      failed.push({...job,error:err.shortMessage??err.message});
    }
  }
  async function withdraw(escrow,start) {
    const recipients=new Set();
    // Include credits created by this pass as well as earlier failed payouts.
    const tip=await provider.getBlockNumber();
    for await (const log of history(escrow,"Credited",start,tip)) recipients.add(log.args.beneficiary);
    for (const who of recipients) if (await escrow.creditOf(who)>0n) await send(escrow,"withdrawFor",who);
  }
  for await (const log of history(court,"Opened",fromBlock,head.number)) {
    const {key,vault,entry,bonus}=log.args;
    if ((await court.cases(key)).settled) continue;
    const e=await at("RoundVault",vault,keeper).entry(entry);
    const mode=(await at("RoundVault",vault,keeper).terms()).mode;
    const start=e.start+(bonus?(mode>=4n?40n:33n)*86400n:0n);
    if ((await court.result(vault,entry,bonus,start)).due<=head.timestamp) await send(court,"settle",key);
  }
  for await (const log of history(orders,"Posted",fromBlock,head.number)) {
    const {id}=log.args;
    const order=await orders.orders(id);
    if (order.amount===0n) continue;
    const first=await at("RoundVault",order.vault,keeper).firstReport(order.entry);
    const eligible=first.submitted!==0n && first.submitted<order.deadline && first.worker!==orders.target &&
      (order.worker===ZeroAddress || first.worker===order.worker);
    if (eligible || order.deadline<=head.timestamp) await send(orders,"settle",id);
  }
  await withdraw(court,fromBlock);
  await withdraw(orders,fromBlock);
  for await (const log of history(factory,"RoundCreated",fromBlock,head.number)) {
    const v=at("RoundVault",log.args.vault,keeper);
    if (await factory.seriesOf(v.target)===ZeroHash || await v.termsHash()!==log.args.termsHash)
      throw Error("Vault commitment mismatch");
    const t=await v.terms();
    if (!await v.closed()) {
      if (await v.activeBookings()>0n) {
        for await (const b of history(v,"Booked",log.blockNumber,head.number)) {
          if (b.args.until<=head.timestamp && (await v.bookings(b.args.seat)).payer!==ZeroAddress)
            await send(v,"expireBooking",b.args.seat);
        }
      }
      const count=await v.registered();
      for (let i=1n; i<=count; ++i) {
        let e=await v.entry(i);
        if (e.done || (await v.nextAction(i)).due>head.timestamp) continue;
        if (!e.delivered) {
          await send(v,"resolveDelivery",i);
          e=await v.entry(i);
        }
        if (e.delivered && !e.done && (await v.nextAction(i)).due<=head.timestamp) await send(v,"finish",i);
      }
      if (t.close<=head.timestamp && await v.activeBookings()===0n && await v.terminal()===count) {
        if (t.pool) {
          if (!await v.poolSealed()) await send(v,"sealPool");
          if (await v.poolSealed()) {
            for (let i=1n; i<=count; ++i) if (!(await v.entry(i)).paid) await send(v,"allocate",i);
          }
        }
        if (!t.pool || await v.allocated()===count) await send(v,"close");
      }
    }
    if (await v.rebate()>0n && await v.rebateDeadline()<=head.timestamp) await send(v,"expireDiscount");
    await withdraw(v,log.blockNumber);
  }
  return {asOfBlock:head.number,actions,failed};
}
