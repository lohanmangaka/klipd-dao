"""Klipd white paper illustrations. Geometry and labels are in SVG user units."""
from html import escape
from math import sin, pi
from pathlib import Path

ART = Path(__file__).resolve().parents[1] / "docs" / "art"
BLACK, WHITE, GREEN = "#080e0b", "#f5fcf7", "#30d158"
MINT, SOFT, LINE, DARK = "#a7ffbd", "#a7bbb1", "#34473b", "#153422"
GOLD = "#ffc880"


def text(x, y, string, size=18, color=WHITE, weight=500, anchor="start", tracking=0):
    return (f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}" font-weight="{weight}" '
            f'text-anchor="{anchor}" letter-spacing="{tracking}">{escape(str(string))}</text>')


def box(x, y, w, h, fill, r=0, stroke="none"):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}"/>'


def dot(x, y, r, fill=GREEN, edge="none", width=1):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{edge}" stroke-width="{width}"/>'


def path(d, stroke=LINE, w=1.5, fill="none", attrs=""):
    return (f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{w}" '
            f'stroke-linecap="round" stroke-linejoin="round" {attrs}/>')


def arrow(x, y, end, color=GREEN):
    return path(f"M{x} {y}H{end}m-8 -6 8 6-8 6", color, 2)


def write(name, title, content, height=260, width=760, background=True):
    base = box(0, 0, width, height, BLACK, 16) if background else ""
    s = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
         f'width="{width}" height="{height}" role="img" aria-label="{escape(title)}" '
         'font-family="Inter, Arial, sans-serif">\n'
         f'<title>{escape(title)}</title>\n{base}\n' + "\n".join(content) + '\n</svg>\n')
    (ART / (name + ".svg")).write_text(s)


def hero():
    # Repeated cuts through a rounded triangular form create the play symbol.
    parts = ['''<defs>
    <radialGradient id="aura"><stop stop-color="#13bc53" stop-opacity=".27"/><stop offset="1" stop-color="#0fb049" stop-opacity="0"/></radialGradient>
    <linearGradient id="edge" x1="0" x2="0.87" y1="0.2" y2="0.78">
      <stop stop-color="#43fa7e"/><stop offset=".21" stop-color="#0fac50"/><stop offset=".45" stop-color="#93ffb3"/>
      <stop offset=".65" stop-color="#12cb56"/><stop offset=".85" stop-color="#097c40"/><stop offset="1" stop-color="#79ffa9"/>
    </linearGradient>
    <linearGradient id="glass" x1=".15" x2=".7" y1="0" y2="1"><stop stop-color="#adffc5"/><stop offset=".4" stop-color="#38e06b"/><stop offset="1" stop-color="#0b9e46"/></linearGradient>
    </defs>
    <ellipse cx="403" cy="258" rx="400" ry="264" fill="url(#aura)"/>''']
    parts.append('<g transform="translate(35 8) scale(.91 .82)">')
    for i in range(47):
        t = i/46
        cx = 238 + 235*t
        cy = 278 - 33*t + 19*sin(pi*t)
        size = 1.12 - .18*t + .15*sin(2*pi*t)
        rot = -38 + 62*t - 22*t**5
        parts.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({rot:.2f}) scale({size:.4f})">')
        parts.append(path("M-104 -151 Q-104 -213 -48 -181 L205 -32 Q259 0 205 32 L-48 181 Q-104 213 -104 151Z",
                          "url(#edge)", 2 if i != 46 else 4, "#061c10",
                          f'stroke-opacity="{.26+.74*t:.2f}" fill-opacity="{.09+.08*t:.2f}"'))
        parts.append("</g>")
    for i in range(1, 13):
        parts.append(f'<g transform="translate(473 245) rotate(2) scale({.94-i*.042:.3f})">')
        parts.append(path("M-104 -151 Q-104 -213 -48 -181 L205 -32 Q259 0 205 32 L-48 181 Q-104 213 -104 151Z",
                          "url(#edge)", 2.5, "#041d0c", 'fill-opacity=".26"'))
        parts.append("</g>")
    parts.append(path("M442 193 Q442 178 456 186 L541 236 Q557 245 541 254 L456 304 Q442 312 442 297Z",
                      MINT, 1.4, "url(#glass)"))
    parts.append('</g>')
    for x,y,dx,dy in [(34,51,1,1),(727,51,-1,1),(34,478,1,-1),(727,478,-1,-1)]:
        parts.append(path(f"M{x+dx*19} {y}H{x}v{dy*19}", "#438a5d",1.5))
    for k in range(28):
        x = 74 + 22.6*k
        parts.append(path(f"M{x:.2f} 478v-{9 if k%3==0 else 4}", "#438a5d",1.3))
    write("cover","A sequence of green frames converges on the play symbol",parts,520,760,False)


def campaign():
    a = []
    for i,(name,sub) in enumerate([("Sponsor","Funds the round"),("Vault","Reserves USDC"),("Creator","Collects reward")]):
        x=125+255*i
        if i<2:
            a.append(arrow(x+64,89,x+187))
            a.append(text(x+127,74,["Deposit","Settlement"][i],16,MINT,550,"middle"))
        a.append(dot(x,89,45,DARK if i!=1 else GREEN, "#35704b" if i!=1 else MINT,1.4))
        icon = ["M-22 -11l22 -11 22 11v4h-44zM-16 -2v15m11 -15v15m10 -15v15m11 -15v15M-21 20h42",
                "M-22 -19h44v38h-44zM-18 24v-5m36 5v-5M15 -7v14M-6 -9a9 9 0 1 0 .01 0M-6 0v-5m0 5 4 3m-4 -3-4 3",
                "M0 -22a10 10 0 1 0 .01 0M-20 20v-3q0 -13 20 -13t20 13v3Z"][i]
        a.append(f'<g transform="translate({x} 89)">'+path(icon,BLACK if i==1 else MINT,2.8)+'</g>')
        a.extend([text(x,167,name,24,WHITE,650,"middle"),text(x,193,sub,17,SOFT,450,"middle")])
    a.append(path("M380 208V238H125v-29m-5 7 5 -7 5 7",SOFT,1.6,attrs='stroke-dasharray="5 5"'))
    a.append(text(396,244,"Unused funds return to sponsor",17,SOFT,520))
    write("01-vault","Sponsor deposits into the vault, which pays the creator and refunds the balance.",a,273)


def seats():
    a=[]
    for i in range(100):
        x=34+i%10*23
        y=27+i//10*23
        a.append(box(x,y,17,17, GREEN if i<90 else DARK,4, "none" if i<90 else "#448459"))
    a += [text(310,58,"100 funded places",30,WHITE,660),
          text(310,90,"100 USDC reserved per place",19,SOFT),
          path("M310 111H718"),text(310,155,"10,000 USDC",35,MINT,670),
          text(310,181,"Maximum reward budget",18,SOFT),
          box(310,218,15,15,GREEN,3),text(337,232,"90 registered",18),
          box(520,218,15,15,DARK,3,"#448459"),text(547,232,"10 unfilled",18)]
    write("02-capacity","One hundred funded places, with ninety registered and ten unfilled.",a,278)


def earnings():
    a=['<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#30d158" stop-opacity=".42"/><stop offset="1" stop-color="#30d158" stop-opacity=".03"/></linearGradient></defs>']
    a += [text(28,29,"Reward  /  USDC",18,SOFT),text(730,37,"Qualifying views",18,SOFT,500,"end")]
    for label,y in [(100,76),(60,140),(20,204),(0,236)]:
        a.extend([path(f"M85 {y}H710",LINE,1,attrs='stroke-dasharray="4 5"'),text(68,y+6,label,17,SOFT,500,"end")])
    for v in [0,20,40,60,80,100]:
        x=85+6.25*v
        a.append(text(x,264,f"{v}k" if v else "0",17,WHITE,500,"middle"))
    a+= [path("M85 204L585 76H710V204Z","none",0,"url(#area)"),
         box(85,204,625,32,DARK,0),path("M85 204H710",MINT,1.4),
         path("M85 204L585 76H710",GREEN,4),dot(460,108,6,BLACK,MINT,3),
         path("M460 108V55H375",MINT),text(363,61,"60k views earn 80",18,MINT,650,"end"),
         text(646,104,"100 cap",18,WHITE,600,"middle"),
         text(395,226,"20 USDC for delivery",17,MINT,600,"middle")]
    write("03-reward","For an accepted edit, the reward rises from 20 to 100 USDC at 80,000 views and stays flat.",a,290)


def evidence():
    a=[text(38,44,"OBSERVATION",15,SOFT,650,tracking=1.4),
       text(320,44,"VERIFICATION",15,SOFT,650,tracking=1.4),text(561,44,"DECISION",15,SOFT,650,tracking=1.4)]
    for i,v in enumerate(["Post + owner","Time window","Metric + count"]):
        y=66+i*57
        a.extend([box(35,y,177,42,"#12201a",9,LINE),text(123,y+27,v,18,WHITE,520,"middle")])
    a.extend([path("M212 87H225Q246 87 246 108V180Q246 201 225 201H212M212 144H246",GREEN,2),
              arrow(246,144,289),box(295,78,183,132,DARK,14,"#38884a"),
              text(386,114,"Pinned proof",20,MINT,620,"middle"),text(386,146,"or",17,SOFT,450,"middle"),
              text(386,177,"4 of 5 signers",20,MINT,620,"middle"),arrow(478,144,535),
              text(565,105,"Valid",21,GREEN,680),text(565,130,"Apply formula",18),
              path("M566 146H716"),text(565,176,"Invalid",21,GOLD,680),text(565,200,"Reject report",18)])
    write("04-evidence","The policy checks facts by proof or threshold signatures before applying the reward formula.",a,253)


def clocks():
    a=[]
    for i,(title,dates,labels) in enumerate([
        ("Delivery",["Day 0","Day 3","Day 9"],["Objections","Review + appeal"]),
        ("Performance",["Day 30","Day 33","Day 36","Day 42"],["Report","Objections","Review + appeal"])]):
        y=83+i*123
        a.append(text(29,y-10,title,20,WHITE,640))
        xs=[201,371,706] if not i else [201,330,459,706]
        for k,s in enumerate(labels):
            x=xs[k]
            a.extend([box(x,y-37,xs[k+1]-x-4,39,DARK if k<len(labels)-1 else "#203e2b",5),
                      text((xs[k+1]+x)/2-2,y-11,s,17,MINT,540,"middle")])
        a.append(path(f"M201 {y+14}H706",GREEN,2))
        for k,x in enumerate(xs):
            a.extend([dot(x,y+14,5,BLACK,MINT,2.5),text(x,y+46,dates[k],17,WHITE,550,"middle")])
    a.append(path("M28 149H731",LINE,1))
    write("05-timeline","Delivery resolves by day nine. A separate performance process ends by day forty-two.",a,281)


def agency():
    a = [text(35,93,"2.00",41,WHITE,670),text(37,122,"USDC gross",18,SOFT),text(37,149,"per 1k views",18,SOFT)]
    a+=[path("M201 66H255C370 66 371 25 498 25H535V109H498C371 109 370 150 255 150H201Z","none",0,GREEN),
        path("M201 151H255C370 151 371 183 498 183H535V219H498C371 219 370 187 255 187H201Z","none",0,MINT),
        text(565,68,"1.40",34,WHITE,680),text(566,97,"Creator · 70%",18,GREEN,580),
        text(565,194,"0.60",34,WHITE,680),text(566,223,"Agency · 30%",18,MINT,580)]
    write("06-agency","A two-USDC award splits into 1.40 for the creator and 0.60 for the agency.",a,255)


def ledger():
    a=[]
    values = [5800,4454.50,348,12.5]
    colors = [GREEN, "#91a7a0", MINT, GOLD]
    a.append(dot(163,146,92,"none",LINE,27))
    offset=0
    for i, (val, label, color) in enumerate(zip(values,["Awards","Refund","Protocol fee","Callers"],colors)):
        span=val/sum(values)*2*pi*92
        a.append(f'<circle cx="163" cy="146" r="92" stroke-width="27" fill="none" stroke="{color}" transform="rotate(-90 163 146)" stroke-dasharray="{span:.3f} 580" stroke-dashoffset="{-offset:.3f}"/>')
        offset+=span
        y=70+i*54
        a.extend([box(331,y-14,14,14,color,3),text(364,y,label,19),text(706,y,f"{val:,.2f}",21,WHITE,620,"end")])
        if i!=3:a.append(path(f"M330 {y+19}H708",LINE,1))
    a.extend([text(163,145,"10,615",29,WHITE,680,"middle"),text(163,169,"USDC",16,SOFT,550,"middle")])
    write("07-ledger","The entire 10,615 USDC deposit is accounted for across four destinations.",a,292)


def discount():
    a=[text(33,44,"348 USDC gross fee",24,WHITE,650),
       box(33,71,460,47,GREEN,7),box(499,71,228,47,MINT,7),
       text(263,102,"232 to the protocol",20,BLACK,650,"middle"),
       text(613,102,"116 held",20,BLACK,650,"middle"),
       path("M613 118V137Q613 149 601 149H221Q209 149 209 161V176M613 137V176",MINT,2)]
    for x,k,v in [(209,"Burn 1,160 KLIPD","Sponsor recovers 116"),(613,"Skip the burn","Protocol keeps 116")]:
        a.extend([path(f"M{x-6} 169l6 7 6 -7",MINT,2),text(x,204,k,19,SOFT,520,"middle"),
                  text(x,233,v,21,WHITE,650,"middle")])
    a.append(text(411,220,"OR",15,GREEN,700,"middle",1))
    write("08-discount","The sponsor can burn 1,160 KLIPD for a 116 USDC discount or let it expire.",a,265)


def governance():
    a=[box(25,24,444,216,DARK,12),text(48,60,"DAO authority",23,MINT,650),
       text(517,60,"Protected",23,WHITE,650),path("M490 32V228",SOFT,1.5,attrs='stroke-dasharray="4 6"')]
    for i,(left,right) in enumerate([("Lock and vote","Live terms"),("Wait at least 14 days","Reserved funds"),("Fund grants or set future policy","Earned credits")]):
        y=106+i*51
        if i!=2:a.append(path(f"M63 {y}v52",GREEN,2))
        a.extend([dot(63,y-6,12,GREEN),text(63,y-1,i+1,14,BLACK,750,"middle"),
                  text(91,y,left,19,WHITE,520),text(551,y,right,18,WHITE,510),
                  box(517,y-11,17,14,"none",3,SOFT),path(f"M520 {y-11}v-5a5.5 5.5 0 0 1 11 0v5",SOFT,1.6)])
    write("09-governance","Governance has authority over future policy and grants, never existing vault obligations.",a,264)


if __name__ == "__main__":
    for draw in (hero, campaign, seats, earnings, evidence, clocks, agency, ledger, discount, governance):
        draw()
