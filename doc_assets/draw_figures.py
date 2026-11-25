from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

OUT = Path(__file__).resolve().parent
FONT = 'C:/Windows/Fonts/segoeui.ttf'
BOLD = 'C:/Windows/Fonts/segoeuib.ttf'

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)

def rect(d, box, fill, radius=20, outline=None, width=1):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)

def arrow(d, x1, y1, x2, y2, color, width=7):
    d.line((x1, y1, x2, y2), fill=color, width=width)
    a=17
    if x2>x1: pts=[(x2,y2),(x2-a,y2-a//2),(x2-a,y2+a//2)]
    elif x2<x1: pts=[(x2,y2),(x2+a,y2-a//2),(x2+a,y2+a//2)]
    else: pts=[(x2,y2),(x2-a//2,y2-a),(x2+a//2,y2-a)]
    d.polygon(pts, fill=color)

def fit(d, xy, value, f, color):
    d.text(xy, value, font=f, fill=color)

def workflow():
    W,H=2000,1160
    im=Image.new('RGB',(W,H),'#f5f3fb'); d=ImageDraw.Draw(im)
    d.rectangle((0,0,W,185), fill='#24154c')
    fit(d,(62,32),'CHANGELENS  /  THE FULL WORKFLOW',font(46,True),'white')
    fit(d,(64,104),'From a reported change to a human release decision',font(30),'#d6cff0')
    xs=[60,540,1020,1500]; y1=255; y2=615; cw=405; ch=228
    cards=[
        ('01','REPORT','Engineer sends email','or submits a form.'),
        ('02','JIRA ISSUE','Reuse email issue;','form creates one issue.'),
        ('03','CONTEXT','Find supported links;','unknown stays visible.'),
        ('04','ROUTE WORK','Apply configured tasks,','owners and deadlines.'),
        ('05','TEST & REVIEW','Actual tests; recorded','results and evidence.'),
        ('06','READINESS','Check required actions;','show blockers and gaps.'),
        ('07','HUMAN DECISION','Owner reviews and','records the decision.'),
        ('08','REPORT & FOLLOW-UP','Show timeline, status,','analytics and open work.'),
    ]
    for i,(n,title,l1,l2) in enumerate(cards):
        row=0 if i<4 else 1
        col=i if row==0 else 7-i
        x=xs[col]; y=y1 if row==0 else y2
        rect(d,(x,y,x+cw,y+ch),'white',24,outline='#ded9ed',width=3)
        rect(d,(x+23,y+22,x+84,y+72),'#eee8ff',15)
        fit(d,(x+33,y+27),n,font(27,True),'#6849b4')
        fit(d,(x+23,y+89),title,font(28,True),'#24154c')
        fit(d,(x+23,y+138),l1,font(25),'#515273')
        fit(d,(x+23,y+174),l2,font(25),'#515273')
    for i in range(3):
        arrow(d,xs[i]+cw+8,y1+114,xs[i+1]-12,y1+114,'#997ed0',7)
        arrow(d,xs[3-i]-8,y2+114,xs[2-i]+cw+12,y2+114,'#997ed0',7)
    arrow(d,xs[3]+cw//2,y1+ch+12,xs[3]+cw//2,y2-14,'#997ed0',7)
    rect(d,(60,900,1940,1040),'#e8e4f5',22)
    fit(d,(85,920),'SEPARATE SECURE NOTE PATH',font(29,True),'#352261')
    fit(d,(85,970),'Issue-linked note  ·  recipient access  ·  expiry  ·  privacy-preserving audit',font(28),'#4f496f')
    fit(d,(62,1090),'ILLUSTRATIVE PLAN  •  Connections and security require implementation and verification.',font(25),'#706b89')
    im.save(OUT/'changelens_workflow.png',dpi=(220,220),optimize=True)

def wireframe():
    W,H=2000,1500
    im=Image.new('RGB',(W,H),'#f4f2f8'); d=ImageDraw.Draw(im)
    d.rectangle((0,0,W,165),fill='#24154c')
    fit(d,(62,30),'CHANGELENS  /  ISSUE VIEW',font(48,True),'white')
    fit(d,(64,102),'Illustrative interface: sample data, not a live application',font(29),'#d5cfee')
    x1,x2=65,1935; y1,y2=215,1368
    rect(d,(x1,y1,x2,y2),'white',30,outline='#e1ddec',width=3)
    d.line((x1+35,345,x2-35,345),fill='#e9e6ef',width=3)
    rect(d,(100,245,345,303),'#eee9fb',14)
    fit(d,(121,255),'CHANGE-204',font(29,True),'#60479c')
    fit(d,(385,247),'Payment API migration',font(43,True),'#241c3d')
    rect(d,(1590,244,1888,309),'#fff0df',16)
    fit(d,(1620,255),'BLOCKED',font(32,True),'#9a471e')
    fit(d,(105,375),'CHANGE OVERVIEW',font(29,True),'#746c87')
    fit(d,(105,431),'Service',font(25),'#726b82')
    fit(d,(105,472),'Payment Service',font(31,True),'#29263a')
    fit(d,(550,431),'Owner',font(25),'#726b82')
    fit(d,(550,472),'Backend team',font(31,True),'#29263a')
    fit(d,(975,431),'Deadline',font(25),'#726b82')
    fit(d,(975,472),'30 Nov · sample',font(31,True),'#29263a')
    d.line((100,540,1900,540),fill='#e9e6ef',width=3)
    fit(d,(105,572),'RELEASE CHECKS',font(30,True),'#241c3d')
    checks=[('IMPLEMENTATION','Complete','#25715c','#e4f5ee'),('INTEGRATION TEST','Failed · team-reported','#9a471e','#fff0df'),('QA REVIEW','Pending','#715494','#f1eafa'),('ROLLBACK TEST','Unknown','#686577','#efedf2')]
    for i,(name,status,color,bg) in enumerate(checks):
        y=632+i*101
        d.line((105,y+80,1260,y+80),fill='#efedf2',width=2)
        fit(d,(115,y+16),name,font(26,True),'#39344a')
        rect(d,(785,y+6,1245,y+61),bg,14)
        fit(d,(806,y+13),status,font(25,True),color)
    rect(d,(1320,578,1883,1040),'#f4f0fc',22)
    fit(d,(1350,606),'NEXT ACTION',font(27,True),'#71549f')
    fit(d,(1350,661),'Investigate the failed',font(29,True),'#29203f')
    fit(d,(1350,705),'integration test',font(29,True),'#29203f')
    fit(d,(1350,780),'Assigned: Backend team',font(25),'#605970')
    fit(d,(1350,822),'Evidence: link supplied',font(25),'#605970')
    fit(d,(1350,864),'Last update: sample',font(25),'#605970')
    d.line((102,1100,1896,1100),fill='#e9e6ef',width=3)
    buttons=[('ADD EVIDENCE','#5d419a','white',105,470),('UPDATE STATUS','#ede8f8','#503a81',500,865),('SECURE NOTE','#ede8f8','#503a81',895,1260)]
    for label,bg,fg,x,xx in buttons:
        rect(d,(x,1150,xx,1225),bg,14)
        tw=d.textbbox((0,0),label,font=font(25,True))[2]
        fit(d,(x+(xx-x-tw)//2,1170),label,font(25,True),fg)
    fit(d,(105,1285),'Secret content stays outside ordinary email, reports and analytics.',font(25),'#6e687d')
    fit(d,(68,1415),'ILLUSTRATIVE ONLY  •  Statuses and interactions are planned, not yet connected.',font(26),'#706b89')
    im.save(OUT/'changelens_issue_wireframe.png',dpi=(220,220),optimize=True)

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    workflow(); wireframe()
