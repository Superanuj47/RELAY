const assert = require('node:assert/strict');
const {buildSync} = require('esbuild');
const {outputFiles} = buildSync({
  stdin: {contents: `
    export {REPLAY_SCENARIOS} from './src/data/seed';
    export {evaluateSensorWindow} from './src/lib/detection';
    export {parseWindow} from './src/components/VehicleLink';
  `, resolveDir:process.cwd()},
  platform:'node', format:'cjs', bundle:true, write:false, external:['react'], jsx:'automatic'
});
const mod = {exports:{}};
new Function('module','require',outputFiles[0].text)(mod,require);
const {REPLAY_SCENARIOS, evaluateSensorWindow: evaluate, parseWindow} = mod.exports;
const expected = {pothole:'keep_monitoring', hard_braking:'no_prompt', possible_crash:'auto_prompt', weak_impact:'possible_miss'};
assert.equal(REPLAY_SCENARIOS.length,4);
for (const {id,sensorTemplate} of REPLAY_SCENARIOS) {
  const input = parseWindow(JSON.stringify({...sensorTemplate,event_id:id}));
  assert.equal(evaluate(input).outcome,expected[id]);
  console.log(id, expected[id]);
}
const boundary = {event_id:'test',acceleration_g:3,speed_before_kmh:25,speed_after_kmh:0,stop_duration_s:8};
for (const [key,value,expected] of [['stop_duration_s',8,true],['stop_duration_s',7.99,false],['speed_before_kmh',24.9,false],['speed_after_kmh',null,false],['acceleration_g',2.99,false]]) {
  assert.equal(evaluate(parseWindow(JSON.stringify({...boundary,[key]:value}))).shouldPromptSafetyCheck,expected);
}
assert.throws(()=>parseWindow('{}'));
assert.throws(()=>parseWindow('{"event_id":"bad","lat":92,"lng":1}'));
console.log('4 scenarios, 5 boundary/missing data checks and 2 malformed packets passed');
