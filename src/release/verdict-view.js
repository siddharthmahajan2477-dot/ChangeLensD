const actions = {
  'No test linked': ['Link a test', 'Saved Review Checklists'],
  'Result not received': ['Review target and run', 'Replay a resolved incident'],
  'Inconclusive': ['Inspect control runs', 'Replay a resolved incident'],
  'Regression reproduced': ['Review failing assertion', 'Replay a resolved incident'],
  'Verified': ['Review release', 'Release Readiness Dashboard']
};
export async function verdictView(request, readCriteria, readWarnings) {
  const data = await readCriteria(request);
  if (!data.criteria.length) return data;
  let scanner;
  try { scanner = await readWarnings(request); }
  catch { scanner = {rows:[],notice:'Could not read linked PRs with current permissions.'}; }
  const checked = scanner.rows.filter(row => row.status === 'checked');
  const warningSummary = checked.length ? {
    checkedPRs:checked.length, fileWarnings:checked.reduce((count,row)=>count+row.warnings.length,0),
    incomplete:Boolean(scanner.notice || checked.length !== scanner.rows.length)
  } : 'unavailable';
  return {...data,scanner,criteria:data.criteria.map(row=>{
    const [nextAction,feature] = actions[row.verdict] || ['Review evidence','Release Readiness Dashboard'];
    return {...row,nextAction,feature,warningSummary};
  })};
}
