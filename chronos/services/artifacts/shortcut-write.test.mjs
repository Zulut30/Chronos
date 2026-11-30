import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

const {writeShortcut,RETRY_MS}=createRequire(import.meta.url)("./shortcut-write.cjs");

test("a shortcut briefly held by the shell is written on a later attempt",async () => {
  const waits=[];
  let attempts=0;
  await writeShortcut(()=>++attempts===3,async ms=>{waits.push(ms);});
  assert.equal(attempts,3);
  assert.deepEqual(waits,RETRY_MS.slice(0,2));
});

test("a shortcut that stays locked reports the Russian error after bounded retries",async () => {
  const waits=[];
  let attempts=0;
  await assert.rejects(writeShortcut(()=>{attempts++;return false;},async ms=>{waits.push(ms);}),
    {message:"Не удалось записать ярлык"});
  assert.equal(attempts,RETRY_MS.length+1);
  assert.deepEqual(waits,RETRY_MS);
  assert.ok(waits.reduce((a,b)=>a+b,0) < 3000,"the user waits a few seconds at most");
});
