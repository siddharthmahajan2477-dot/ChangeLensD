import { setDisplayText } from './display-values.js';
import { aiActivitySeries, aiReportSnapshot } from './ai-activity.js';
import { drawChart } from './daily-changes.js';
import { reportButtons } from './report-download.js';
import { reportPresentation } from './report-presentation.js';

function node(tag,text) {
  const element=document.createElement(tag);
  if(text!==undefined)setDisplayText(element,text);
  return element;
}
function button(text,fn) {
  const control=node('button',text);
  control.type='button';
  control.className='workspace-secondary';
  control.onclick=fn;
  return control;
}
function section(title,body) {
  const details=node('details');
  details.append(node('summary',title),body);
  return details;
}

export function mountAiConnections(host,invoke,{issueKey,hasIssue,active,chooseIssue}) {
  const status=node('p');
  const feedback=node('div');
  feedback.className='cl-inline-feedback';
  const fix=node('button');
  fix.type='button';
  fix.hidden=true;
  feedback.append(status,fix);
  const offerFix=(message,label,run)=>{
    status.textContent=message;
    fix.textContent=label;
    fix.onclick=run;
    fix.hidden=false;
  };
  const testPrompt=node('p');
  function showPrompt(key) { testPrompt.textContent='Test prompt · What still blocks this release? Jira issue '+(key||'your Jira issue key')+'.'; }
  showPrompt(issueKey);
  status.setAttribute('role','status');
  const setup=node('div');
  const settings=node('div');
  const work=node('section');
  const results=node('div');
  const reports=node('div');
  const reportPanels=['AI Summary','AI Activity Graph','AI Detailed Report'].map(title=>{
    const panel=node('section');
    panel.append(node('h4',title));
    reports.append(panel);
    return panel;
  });
  const header=node('div');
  header.className='cl-home-actions';
  if (!hasIssue) header.append(button('Choose a Jira issue in Today',chooseIssue));
  const policyPanel=section('Project action permissions',settings);
  if (header.childElementCount) host.append(header);
  host.append(feedback,section('Connect an external AI client',setup),policyPanel,work);
  if (hasIssue) host.append(section('AI reports',reports));
  work.append(node('h3','Your Jira comment drafts'),results);
  let source,summary,detail,graph;
  const style=reportPresentation('ai',{pdfOnly:true});
  const range=node('select');
  const rangeLabel=node('label','Date range ');
  for (const [value,label] of [['week','Week'],['month','Month'],['year','Year'],['since','Since first recorded action']]) range.add(new Option(label,value));
  range.value='month';
  rangeLabel.append(range);
  reportPanels[1].append(rangeLabel);
  for (const panel of reportPanels) panel.append(button('Refresh report',()=>{if(!refresh.disabled)void load();}));
  const resetSummary=reportButtons(reportPanels[0],'AI Summary',()=>summary,style);
  const resetGraph=reportButtons(reportPanels[1],'AI Activity Graph',()=>graph,item=>({
    ...style,lines:['AI Activity Graph',item.issue,item.period,item.coverage],
    drawPage(canvas,index) {
      if(index!==0)return;
      const ctx=canvas.getContext('2d');
      const max=Math.max(4,Math.ceil(Math.max(...item.days.map(day=>day.count??0))/4)*4);
      drawChart(ctx,item.days,330,'bar',max,'Jira-confirmed comments per day');
      drawChart(ctx,item.days,860,'line',max,'Daily completed work trend');
    }
  }));
  const resetDetail=reportButtons(reportPanels[2],'AI Detailed Report',()=>detail,style);
  function updateGraph() {
    resetGraph();
    const visible=source && aiActivitySeries(source,range.value);
    graph=visible ? {...visible,issue:source.issueKey,coverage:summary.Coverage} : null;
  }
  range.onchange=updateGraph;

  const scoped = extra=>({...(issueKey?{issueKey}:{}),...extra});
  const refresh=button('Refresh AI actions',load);
  work.insertBefore(refresh,results);
  async function load() {
    if (!hasIssue) {refresh.disabled=true;results.textContent='Choose a Jira issue to review your AI actions.';return;}
    refresh.disabled=true;
    source=summary=detail=graph=null;
    resetSummary();
    resetGraph();
    resetDetail();
    results.textContent='Reading Jira action records…';
    try {
      const data=await invoke('getAiIssueActivity',scoped());
      if(!active())return;
      source=data;
      showPrompt(data.issueKey);
      const {rows, ...details}=aiReportSnapshot(data);
      summary=details;
      detail={...details,Actions:rows};
      updateGraph();
      results.replaceChildren(node('p', data.issueKey+' · '+details['Current situation']),node('p',details['Current evidence']));
      if(data.partial) results.append(node('p','Action history is partial.'));
      if(!data.rows.length) results.append(node('p','No MCP comment drafts recorded for this issue.'));
      for(const entry of data.rows) {
        const content=node('div');
        const heading=(entry.source||'AI')+' · '+entry.status+' · '+entry.updatedAt;
        if(entry.draft && entry.status==='awaiting approval') {
          const draft=node('pre',entry.draft);
          draft.className='cl-ai-draft';
          const actionStatus=node('p');
          actionStatus.setAttribute('role','status');
          let confirmed=false;
          const approve=button('Approve draft',async event=>{
            if(event.isTrusted!==true || refresh.disabled || approve.disabled || !active())return;
            if(!confirmed) {confirmed=true;approve.textContent='Confirm and post comment';actionStatus.textContent='This posts the exact text above to '+data.issueKey+'.';return;}
            approve.disabled=refresh.disabled=true;
            try {
              await invoke('approveAiComment',scoped({draftId:entry.id}));
              if(active())await load();
            } catch { actionStatus.textContent='Could not confirm the result. Refresh before taking further action.'; }
            finally {approve.disabled=refresh.disabled=false;confirmed=false;approve.textContent='Approve draft';}
          });
          content.append(draft,approve,actionStatus);
        } else if(entry.link && entry.commentId && entry.status==='posted') {
          const link=node('a','Open posted Jira comment');
          link.href=entry.link;
          link.target='_blank';
          link.rel='noopener noreferrer';
          content.append(link);
        } else content.append(node('p',entry.status==='posting unconfirmed'?'Check the Jira comments before attempting another write.':'No verified Jira comment link.'));
        const record = section(heading, content);
        if (entry.draft && entry.status === 'awaiting approval') {
          results.append(node('p', 'A Jira comment draft is awaiting your review.'), button('Review draft', () => {
            record.open = true;
            record.querySelector('summary').focus();
          }));
        }
        results.append(record);
      }
    } catch { if(active())results.textContent='Could not load your AI actions. Check Jira access and refresh.'; }
    finally {refresh.disabled=false;}
  }

  async function configure() {
    fix.hidden=true;
    status.textContent='Loading AI connection settings…';
    try {
      const {url,policy,canManage}=await invoke('getAiPolicy');
      if(!active())return;
      const link=node('input');
      link.value=url;
      link.readOnly=true;
      link.setAttribute('aria-label','ChangeLens MCP URL');
      const client=node('select');
      for(const name of ['Codex','Claude Code','Gemini CLI','Other remote MCP client'])client.add(new Option(name,name));
      const clientLabel=node('label','AI client ');
      clientLabel.append(client);
      const instruction=node('p');
      const command=node('pre');
      function showClient() {
        const values={
          Codex:'codex.cmd mcp add changelens --url "'+url+'"',
          'Claude Code':'claude mcp add --transport http changelens '+url,
          'Gemini CLI':'gemini mcp add --transport http changelens '+url
        };
        command.textContent=values[client.value] || '';
        command.hidden=!command.textContent;
        instruction.textContent='Add the remote MCP URL, then sign in to the Jira site with Atlassian OAuth.';
      }
      client.onchange=showClient;
      showClient();
      const verify = button('Test Jira read', async event => {
        const control = event.currentTarget;
        if (!hasIssue || control.disabled) return;
        control.disabled = true;
        status.textContent = 'Checking Jira issue access…';
        fix.hidden=true;
        try {
          const result = await invoke('verifyConnectionIssue',scoped({provider:'Atlassian MCP'}));
          if(active())status.textContent = result.message;
        } catch {
          if(active())offerFix('Could not read this Jira issue. Check AI policy and Jira access.','Open AI permissions',()=>{
            policyPanel.open=true;
            policyPanel.querySelector('summary').focus();
          });
        } finally {control.disabled=false;}
      });
      verify.hidden = !hasIssue;
      setup.append(node('p','A site administrator enables ChangeLens tools in Atlassian Connected apps.'),clientLabel,link,
        button('Copy MCP URL',async()=>{try{await navigator.clipboard.writeText(url);status.textContent='MCP URL copied.';}
          catch{link.focus();link.select();status.textContent='Copy the selected URL.';}}),
        instruction,command,testPrompt,verify,node('p','Your organization decides which tools to enable. Jira permissions and project approval rules apply to every action.'));

      const read=node('select');
      read.add(new Option('Manual · use Jira directly','manual'));
      read.add(new Option('Automatic · respond to AI read requests','automatic'));
      read.value=policy.read;
      const comment=node('select');
      comment.add(new Option('Manual · write comments in Jira','manual'));
      comment.add(new Option('Approval required · allow MCP drafts','approval'));
      comment.value=policy.comment;
      for(const [title,input] of [['Read Jira issue context',read],['Post Jira comment',comment]]) {
        const label=node('label',title+' ');
        input.disabled=!canManage;
        label.append(input);
        settings.append(label);
      }
      if(canManage) settings.append(button('Save AI action policy',async event=>{
        const control=event.currentTarget;
        if(event.isTrusted!==true||control.disabled)return;
        control.disabled=true;
        try{await invoke('saveAiConnectionPolicy',{read:read.value,comment:comment.value});status.textContent='AI action policy saved.';}
        catch{status.textContent='Could not save AI policy. Check your project administrator access.';}
        finally{control.disabled=false;}
      }));
      else settings.append(node('p','A Jira project administrator can change these permissions.'));
      status.textContent='';
    } catch { if(active())offerFix('AI connection settings are unavailable.','Reload AI settings',configure); }
  }
  void configure();
  void load();
}
