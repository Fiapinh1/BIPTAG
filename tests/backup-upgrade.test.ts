import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {expect, it} from 'vitest';
import {db} from '../src/db/db';

it('upgrades a populated version 8 device without removing audits, history, stars, registrations or errors', async () => {
  await db.open();
  const schema = Object.fromEntries(db.tables.filter(table => !['backupStates','backupJobs','auditTrash'].includes(table.name))
    .map(table => [table.name,[table.schema.primKey.src,...table.schema.indexes.map(index=>index.src)].join(',')]));
  await db.delete();
  const previous = new Dexie('biptag-db');previous.version(8).stores(schema);
  const fixtures = {
    audits:{id:'audit',farmName:'Coroada',status:'in_progress'},
    auditRecords:{id:'history',auditId:'audit',observedAnimal:'1415',source:'nfc'},
    tagAssignments:{id:'base',auditId:'audit',tagNumber:'984000009159339'},
    effectiveTagAssignments:{id:'effective',auditId:'audit',tagNumber:'984000009159339'},
    knownIssues:{id:'error',auditId:'audit',type:'stopped_sending'},
    registrationFarms:{id:'farm',name:'Coroada',nameKey:'coroada'},
    registeredTags:{id:'registration',farmId:'farm',tagNumber:'984000009159339',animal:'1415'},
    animalWatches:{id:'watch',farmKey:'coroada',animal:'1415',note:'Avisar equipe',status:'looking'}
  };
  for(const [name,row] of Object.entries(fixtures)) await previous.table(name).add(row);
  previous.close();await db.open();expect(db.verno).toBe(9);
  for(const [name,row] of Object.entries(fixtures)) expect(await db.table(name).get(row.id)).toEqual(row);
  for(const name of ['backupStates','backupJobs','auditTrash']) expect(await db.table(name).count()).toBe(0);
  await db.delete();
});
