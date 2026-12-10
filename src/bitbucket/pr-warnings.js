import {patterns} from './warning-patterns.js';

export function unavailable(reason = 'The complete PR diff could not be read.') {
  return {status:'Diff unavailable', reason, next:'Check the issue link and your Bitbucket access, then retry.'};
}
export function criterionWarning(verdict) {
  return verdict === 'No test linked' ? {label:'Warning sign', reason:'This criterion has no linked test.', next:'Link the reviewed test in the saved checklist.'} : null;
}
export function scanDiff(diff) {
  if (typeof diff !== 'string' || diff.length > 512000) return unavailable();
  if (!diff.length) return {status:'checked', warnings:[]};
  const files = [];
  let file, removed = 0, added = 0;
  for (const line of diff.replace(/\r\n/g,'\n').split('\n')) {
    if (line === '\\ No newline at end of file') continue;
    if (removed || added) {
      if (line.startsWith(' ')) { removed--; added--; }
      else if (line.startsWith('-')) removed--;
      else if (line.startsWith('+')) {
        added--;
        if (patterns.marker.test(line.slice(1))) file.marker = true;
      } else return unavailable();
      if (removed < 0 || added < 0) return unavailable();
      continue;
    }
    if (!line) continue;
    if (line.startsWith('diff --git ')) {
      const paths = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      if (!paths || paths[1].includes(' b/') || paths[2].includes(' b/')) return unavailable();
      file = {old:paths[1], path:paths[2]};
      files.push(file);
    } else if (!file) return unavailable();
    else if (line.startsWith('@@ ')) {
      const match = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
      if (!match) return unavailable();
      removed = Number(match[1] ?? 1); added = Number(match[2] ?? 1);
      file.changed = true;
    } else if (line.startsWith('deleted file mode ')) file.deleted = true;
    else if (line.startsWith('rename to ')) file.renamed = true;
    else if (/^(?:index |--- |\+\+\+ |old mode |new mode |new file mode |similarity index |rename from )/.test(line)) continue;
    else return unavailable();
  }
  if (removed || added || !files.length || files.some(f=>!f.changed && !f.deleted && !f.renamed)) return unavailable();
  const sources = new Map(files.filter(f=>f.changed && !f.deleted && patterns.source.test(f.path) && !patterns.test.test(f.path))
    .map(f=>[f.path.replace(patterns.source,''), f.path]));
  const warnings = [];
  for (const f of files) {
    const warn = (path,reason,next)=>warnings.push({label:'Warning sign',path,reason,next});
    if (patterns.test.test(f.old) && (f.deleted || (f.renamed && !patterns.test.test(f.path))))
      warn(f.old, f.deleted?'Test file deleted.':'Test file renamed outside the test naming convention.','Review the replacement coverage.');
    if (!f.deleted && patterns.test.test(f.path)) {
      if (f.marker) warn(f.path,'An added line contains a skip, focus or todo marker.','Review the added line and the tests selected by CI.');
      const sibling = f.path.replace(/(^|\/)__tests__\//,'$1').replace(patterns.testSuffix,'').replace(patterns.source,'');
      if (f.changed && sources.has(sibling)) warn(f.path,'Matching source file also changed: '+sources.get(sibling),'Check independently that the assertion still captures the criterion.');
    }
  }
  return {status:'checked',warnings};
}
