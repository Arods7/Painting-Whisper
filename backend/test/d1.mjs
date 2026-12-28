import {DatabaseSync} from 'node:sqlite';
export class SqliteD1 {
  constructor(path=':memory:') {this.database=new DatabaseSync(path);this.database.exec('PRAGMA foreign_keys=ON');this.queue=Promise.resolve();}
  prepare(sql) {return new Statement(this,sql);}
  async batch(statements) {
    const execute=async()=>{
      this.database.exec('BEGIN');
      try {const results=[];for(const statement of statements)results.push(await statement.run());this.database.exec('COMMIT');return results;}
      catch(error){this.database.exec('ROLLBACK');throw error;}
    };
    const result=this.queue.then(execute);this.queue=result.catch(()=>{});return result;
  }
  exec(sql) {this.database.exec(sql);}
  close() {this.database.close();}
}
class Statement {
  constructor(owner,sql,args=[]) {this.owner=owner;this.sql=sql;this.args=args;}
  bind(...args) {return new Statement(this.owner,this.sql,args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v));}
  async first() {return this.owner.database.prepare(this.sql).get(...this.args)||null;}
  async all() {return {success:true,results:this.owner.database.prepare(this.sql).all(...this.args)};}
  async run() {const result=this.owner.database.prepare(this.sql).run(...this.args);return {success:true,meta:{changes:Number(result.changes)},results:[]};}
}
