import {runTests} from './backend.test.mjs';
const result=await runTests();
console.log(JSON.stringify(result,null,2));
