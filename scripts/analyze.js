// Read a local packet from stdin or evaluate the completely synthetic example.
import {readFileSync} from "node:fs";
import {samplePacket} from "./fixtures.js";
import {analyzePacket} from "../oracle/reports.js";

const example=process.argv[2]==="--example";
if(!example && process.stdin.isTTY)throw Error("Pipe one verified local packet on stdin or use --example");
const input=example?samplePacket(4,1700000000,100000,{pattern:"stop",events:400}):
  JSON.parse(readFileSync(0,"utf8"));
const {diagnostics,units,root}=analyzePacket(input);
console.log(JSON.stringify({synthetic:example,mode:input.mode,units,root,...diagnostics},null,2));
