const fixture = [
  ['Sample issue fixture', 'Checkout records exactly one charge', 'Owner · Sample release owner'],
  ['Sample checklist fixture', 'Acceptance criterion · One checkout produces one settled charge', 'QA review · Passed in this example'],
  ['Sample replay fixture', 'Known-bad version · Failed', 'Fix · Passed', 'Candidate · Passed', 'Illustration only. No signed report or CI run is attached.'],
  ['Sample approval fixture', 'Independent reviewer · Sample approver', 'Decision illustrated · Approved'],
  ['Sample cloud observation fixture', 'Environment · Sample staging', 'Endpoint probe illustrated · HTTP 200']
];

// This screen is browser-only. It receives no Jira context, resolver or write client.
export function mountDemoSample(document, host) {
  const panel = document.createElement('section');
  panel.setAttribute('aria-label', 'Sample workspace');
  const open = document.createElement('button');
  open.type = 'button';
  open.textContent = 'Open sample workspace';
  const content = document.createElement('div');
  content.hidden = true;
  const heading = document.createElement('h2');
  heading.textContent = 'Sample workspace';
  heading.tabIndex = -1;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Remove sample';
  open.onclick = () => {
    const records = fixture.map(([title, ...lines]) => {
      const section = document.createElement('section');
      const label = document.createElement('h3');
      label.textContent = title;
      section.append(label, ...lines.map(text => {
        const line = document.createElement('p');
        line.textContent = text;
        return line;
      }));
      return section;
    });
    content.replaceChildren(heading, remove, ...records);
    open.hidden = true;
    content.hidden = false;
    heading.focus();
  };
  remove.onclick = () => {
    content.replaceChildren();
    content.hidden = true;
    open.hidden = false;
    open.focus();
  };
  panel.append(open, content);
  host.append(panel);
}