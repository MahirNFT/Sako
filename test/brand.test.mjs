import test from 'node:test';
import assert from 'node:assert/strict';
import {patches,replaceOnce} from '../scripts/brand.mjs';
test('fails closed on missing and duplicated anchors',()=>{assert.throws(()=>replaceOnce('abc','missing','x'));assert.throws(()=>replaceOnce('aa','a','x'));assert.equal(replaceOnce('abc','b','X'),'aXc');});
test('desktop metadata retains package license and workspace',()=>{const out=JSON.parse(patches['package.json'](JSON.stringify({license:'MIT',workspaces:['x'],build:{productName:'old'}})));assert.equal(out.build.productName,'SAKO');assert.equal(out.license,'MIT');assert.deepEqual(out.workspaces,['x']);});
test('visible brand also appears on small screens',()=>{const out=patches['components/StandaloneShell.js']("tracking-tight hidden sm:block text-white {copy.shell.brand} localStorage.getItem('vadoo_banner_dismissed') !== '1'");assert.match(out,/SAKO/);assert.doesNotMatch(out,/hidden sm:block/);});
