import api,{route} from '@forge/api';
import {latestChecklist} from '../evidence/checklist-state.js';
import {todayCriteria} from './rehearsal-forge.js';
import {getLinkedWarnings} from '../bitbucket/linked-warnings.js';
import {verdictView} from './verdict-view.js';

export async function loadChecklist(key) {
  const response=await api.asUser().requestJira(route`/rest/api/3/issue/${key}/comment?orderBy=-created&maxResults=100`,{headers:{Accept:'application/json'}});
  if(!response.ok) throw Error('Could not load checklist history.');
  return latestChecklist(await response.json());
}
export const readVerdicts=request=>verdictView(request,req=>todayCriteria(req,loadChecklist),getLinkedWarnings);
