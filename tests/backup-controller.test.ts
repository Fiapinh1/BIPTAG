import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {db} from '../src/db/db';
import {getBackupStatus,startDeviceBackups} from '../src/services/backup-controller';

const mocked=vi.hoisted(()=>({capture:vi.fn(),send:vi.fn()}));
vi.mock('../src/services/backup-queue',()=>({captureBackupQueue:mocked.capture}));
vi.mock('../src/services/cloud-sync',()=>({syncAllAuditsToSupabase:mocked.send}));
let cleanup=()=>{};
let online=true;
beforeEach(async()=>{
  await db.open();for(const t of db.tables)await t.clear();
  await db.backupStates.put({key:'audit:one',ownerId:'account',confirmedAt:'2026-12-09T13:01:00Z',confirmedHash:'confirmed'});
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','Date']});
  vi.stubGlobal('window',new EventTarget());vi.stubGlobal('document',Object.assign(new EventTarget(),{visibilityState:'visible'}));
  online=true;vi.stubGlobal('navigator',{get onLine(){return online;}});
  mocked.capture.mockReset().mockResolvedValue(undefined);mocked.send.mockReset().mockResolvedValue({sent:0});
});
afterEach(()=>{cleanup();cleanup=()=>{};vi.useRealTimers();vi.unstubAllGlobals();});
const changed=()=>Dexie.on.storagemutated.fire({'idb://biptag-db/auditRecords/':{} as never});
describe('background backup scheduling',()=>{
  it('sends independently after opening and periodically without downloading or restoring anything',async()=>{
    cleanup=startDeviceBackups('account');await vi.advanceTimersByTimeAsync(3100);
    await vi.waitFor(()=>expect(getBackupStatus().phase).toBe('confirmed'));
    expect(mocked.send).toHaveBeenCalledWith('account');
    await vi.advanceTimersByTimeAsync(20000);await vi.waitFor(()=>expect(mocked.send.mock.calls.length).toBeGreaterThan(1));
  });
  it('captures the queue offline and retries on reconnection',async()=>{
    online=false;cleanup=startDeviceBackups('account');await vi.advanceTimersByTimeAsync(3100);
    await vi.waitFor(()=>expect(mocked.capture).toHaveBeenCalled());expect(mocked.send).not.toHaveBeenCalled();
    online=true;window.dispatchEvent(new Event('online'));await vi.advanceTimersByTimeAsync(20000);
    await vi.waitFor(()=>expect(mocked.send).toHaveBeenCalled());
  });
  it('does not claim a newly saved reading is protected by an older in-flight acknowledgement',async()=>{
    let complete!:()=>void;mocked.send.mockImplementation(()=>new Promise(resolve=>{complete=()=>resolve({sent:1});}));
    cleanup=startDeviceBackups('account');await vi.advanceTimersByTimeAsync(3100);
    await vi.waitFor(()=>expect(complete).toBeTypeOf('function'));
    changed();complete();await vi.waitFor(()=>expect(getBackupStatus().phase).toBe('pending'));
    await vi.advanceTimersByTimeAsync(4000);expect(mocked.send).toHaveBeenCalledTimes(1);
  });
  it('keeps a failed backup visible and retries later without blocking field work',async()=>{
    mocked.send.mockRejectedValueOnce(new Error('Connection lost'));
    cleanup=startDeviceBackups('account');await vi.advanceTimersByTimeAsync(3100);
    await vi.waitFor(()=>expect(getBackupStatus().phase).toBe('error'));
    await vi.advanceTimersByTimeAsync(20000);await vi.waitFor(()=>expect(getBackupStatus().phase).toBe('confirmed'));
  });
  it('stops the previous account coordinator and ignores a late reply after logout',async()=>{
    let complete!:()=>void;mocked.send.mockImplementation(()=>new Promise(resolve=>{complete=()=>resolve({sent:1});}));
    cleanup=startDeviceBackups('account');await vi.advanceTimersByTimeAsync(3100);await vi.waitFor(()=>expect(complete).toBeTypeOf('function'));
    cleanup();complete();await vi.advanceTimersByTimeAsync(40000);expect(mocked.send).toHaveBeenCalledTimes(1);expect(getBackupStatus().phase).toBe('local');
  });
});
