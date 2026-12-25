# turns the Dela lettering in Signal's Mac icon into outlines, so it doesn't need the font
import re,sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
f=TTFont('../fonts/DelaGothicOne.ttf'); gs=f.getGlyphSet(); cm=f.getBestCmap(); U=f['head'].unitsPerEm
p='packs/signal/icon-macos.svg'; s=open(p).read()
def rep(m):
    a=dict(re.findall(r'([\w-]+)="([^"]*)"',m.group(1))); t=m.group(2); k=float(a['font-size'])/U; adv=sum(gs[cm[ord(c)]].width for c in t)*k
    x=float(a['x'])-(adv if a.get('text-anchor')=='end' else 0); out=''
    for c in t:
        g=gs[cm[ord(c)]]; pen=SVGPathPen(gs,ntos=lambda v:str(round(v))); g.draw(pen); out+=f'<path transform="translate({x:.2f} {a["y"]}) scale({k:.5f} {-k:.5f})" d="{pen.getCommands()}"/>'; x+=g.width*k
    return f'<g fill="{a["fill"]}">{out}</g>'
s2,n=re.subn(r'<text ([^>]*)>([^<]*)</text>',rep,s); open(p,'w').write(s2); print(n,'texts outlined')
