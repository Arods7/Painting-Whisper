import {runTests} from './backend.test.mjs';
import {runCollectorTests} from './collector.test.mjs';
const result=await runTests(),collector=runCollectorTests();
console.log(JSON.stringify({passed:result.passed+collector.length,tests:[...result.tests,...collector]},null,2));
