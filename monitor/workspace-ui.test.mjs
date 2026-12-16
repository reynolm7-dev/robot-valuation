import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalModule, workspaceGroupFor } from '../site/app/workspace.js';
test('workspace groups cover all ten primary modules',()=>{for(const id of ['overview','map','fleet','safety','tasks','production','maintenance','intelligence','financials','settings'])assert.equal(canonicalModule(id),id);});
test('legacy routes resolve into their canonical workspace module',()=>{for(const [route,id] of Object.entries({robots:'fleet',jobs:'tasks',parts:'production',money:'financials',notes:'maintenance',reports:'intelligence',home:'overview'}))assert.equal(canonicalModule(route),id);});
test('workspace groups expose related modules and reject unknown routes',()=>{assert.deepEqual(workspaceGroupFor('fleet').modules.map(([id])=>id),['overview','map','fleet','safety']);assert.deepEqual(workspaceGroupFor('production').modules.map(([id])=>id),['tasks','production','maintenance']);assert.deepEqual(workspaceGroupFor('financials').modules.map(([id])=>id),['financials']);assert.equal(workspaceGroupFor('not-a-module'),null);});
