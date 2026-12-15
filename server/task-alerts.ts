import {actionItems} from '../src/management.js';
import {todayMY,type NdaRecord} from '../src/core.js';
import {PgSupplierStore} from './supplier-store.js';
import type {Pool} from './db.js';

export async function taskCounts(pool:Pool,day=todayMY()){
  const index=await new PgSupplierStore(pool).workspaceIndex();
  const records=await pool.query<NdaRecord>('SELECT id,reference_code reference,fields FROM nda_record WHERE deleted_at IS NULL');
  const tasks=actionItems(index,records.rows,day).filter(t=>t.category!=='planned');
  const count=(category:string)=>tasks.filter(t=>t.category===category).length;
  return {total:tasks.length,expired:count('expired'),follow:count('follow'),expiring:count('expiring'),
    review:count('confirm')+count('missing'),incomplete:count('incomplete')};
}
