import test from 'node:test';
import assert from 'node:assert/strict';
import {validateImage,scaledDimensions,MAX_INPUT_BYTES} from '../scripts/local-image.mjs';
test('valid JPEG, PNG, WebP signatures',()=>{assert.equal(validateImage('image/jpeg',100,[255,216,255]),'image/jpeg');assert.equal(validateImage('image/png',100,[137,80,78,71,13,10,26,10]),'image/png');assert.equal(validateImage('image/webp',100,Array.from(Buffer.from('RIFF0000WEBP'))),'image/webp');});
test('rejects spoofed and unsupported files and oversized input',()=>{assert.throws(()=>validateImage('image/png',100,[255,216,255]));assert.throws(()=>validateImage('image/svg+xml',100,[60,115,118,103]));assert.throws(()=>validateImage('image/jpeg',MAX_INPUT_BYTES+1,[255,216,255]));assert.throws(()=>validateImage('image/jpeg',0,[255,216,255]));});
test('bounds dimensions without enlarging',()=>{assert.deepEqual(scaledDimensions(4000,2000),{width:1024,height:512});assert.deepEqual(scaledDimensions(200,300),{width:200,height:300});assert.throws(()=>scaledDimensions(100000,100000));assert.throws(()=>scaledDimensions(0,0));});
