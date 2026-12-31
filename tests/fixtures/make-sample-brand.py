# 架空の会社「サンプル商事」の PowerPoint を作る（python-pptx と Pillow が要る）。できたものを sample-brand.pptx、
# LibreOffice で PDF にしたものを sample-brand.pdf として置いてある。
# 使い方: mkdir -p /tmp/fx && python3 make-sample-brand.py
import copy, re, sys, zipfile, io
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.dml import MSO_THEME_COLOR
from PIL import Image, ImageDraw
def logo(p):
    im=Image.new('RGBA',(480,120),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse((6,6,114,114),fill=(0,122,94,255)); d.ellipse((60,30,150,120),fill=(242,166,30,230))
    for i,w in enumerate((250,170)): d.rounded_rectangle((180,28+i*40,180+w,48+i*40),10,fill=(24,52,60,255))
    im.save(p)
logo('/tmp/fx/logo.png')
prs=Presentation(); prs.slide_width=Inches(13.333); prs.slide_height=Inches(7.5)
m=prs.slide_master
sc=prs.slide_width/9144000; sy=prs.slide_height/6858000
for part in [m]+list(m.slide_layouts):
    for sp in part.placeholders:
        el=sp._element
        x=el.spPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}xfrm')
        if x is not None:
            sp.left,sp.top,sp.width,sp.height=[int(v*f) for v,f in zip((sp.left,sp.top,sp.width,sp.height),(sc,sy,sc,sy))]
def rect(shapes,kind,x,y,w,h,theme=None,rgb=None):
    s=shapes  # master の spTree にじかに入れる
# マスター：上の帯（accent1）、ロゴ、フッター
tmp=prs.slides.add_slide(m.slide_layouts[6])
def mv(shape,target):
    el=shape._element; el.getparent().remove(el); target.shapes._spTree.insert(2,el)
b=tmp.shapes.add_shape(MSO_SHAPE.RECTANGLE,0,0,Inches(0.28),prs.slide_height); b.fill.solid(); b.fill.fore_color.theme_color=MSO_THEME_COLOR.ACCENT_1; b.line.fill.background(); mv(b,m)
l=tmp.shapes.add_shape(MSO_SHAPE.RECTANGLE,Inches(0.8),Inches(1.35),Inches(11.7),Emu(19050)); l.fill.solid(); l.fill.fore_color.theme_color=MSO_THEME_COLOR.ACCENT_2; l.line.fill.background(); mv(l,m)
t=tmp.shapes.add_textbox(Inches(0.8),Inches(7.0),Inches(5),Inches(0.35)); t.text_frame.text='© Sample Trading Co.'; t.text_frame.paragraphs[0].runs[0].font.size=Pt(10); t.text_frame.paragraphs[0].runs[0].font.color.rgb=RGBColor(0x66,0x66,0x66); mv(t,m)
# ロゴ：画像の関係をマスターに付ける
ip,rid=m.part.get_or_add_image_part('/tmp/fx/logo.png')
pic=tmp.shapes.add_picture('/tmp/fx/logo.png',Inches(11.2),Inches(0.35),width=Inches(1.7))
pic._element.blipFill.blip.rEmbed=rid; mv(pic,m)
# 見出し
for ph in m.placeholders:
    if ph.placeholder_format.type==1: ph.left,ph.top,ph.width,ph.height=Inches(0.8),Inches(0.4),Inches(10),Inches(0.85)
    if ph.placeholder_format.type==2: ph.left,ph.top,ph.width,ph.height=Inches(0.8),Inches(1.7),Inches(11.7),Inches(4.9)
title,content,sec=m.slide_layouts[0],m.slide_layouts[1],m.slide_layouts[2]
for lay in (title,sec):
    lay._element.set('showMasterSp','0')
from lxml import etree
A='http://schemas.openxmlformats.org/drawingml/2006/main'; P='http://schemas.openxmlformats.org/presentationml/2006/main'
def bg(lay,xml):
    c=lay._element.cSld; e=etree.fromstring(f'<p:bg xmlns:p="{P}" xmlns:a="{A}"><p:bgPr>{xml}<a:effectLst/></p:bgPr></p:bg>'); c.insert(0,e)
bg(title,'<a:gradFill><a:gsLst><a:gs pos="0"><a:schemeClr val="accent1"/></a:gs><a:gs pos="100000"><a:schemeClr val="accent1"><a:lumMod val="60000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="2700000"/></a:gradFill>')
bg(sec,'<a:solidFill><a:schemeClr val="accent2"/></a:solidFill>')
tri=tmp.shapes.add_shape(MSO_SHAPE.RIGHT_TRIANGLE,Inches(8.5),Inches(2.5),Inches(4.84),Inches(5)); tri.fill.solid(); tri.fill.fore_color.theme_color=MSO_THEME_COLOR.ACCENT_2; tri.line.fill.background(); tri._element.spPr.find(f'{{{A}}}xfrm').set('flipH','1'); mv(tri,title)
def color(ph,rgb,sz,algn=None):
    b=ph._element.txBody; ls=b.find(f'{{{A}}}lstStyle')
    for c in list(ls): ls.remove(c)
    ls.append(etree.fromstring(f'<a:lvl1pPr xmlns:a="{A}" algn="l"><a:buNone/><a:defRPr sz="{sz}" b="1"><a:solidFill><a:srgbClr val="{rgb}"/></a:solidFill></a:defRPr></a:lvl1pPr>'))
for lay in (title,sec):
    for ph in lay.placeholders:
        if ph.placeholder_format.type in (1,3): ph.left,ph.top,ph.width,ph.height=Inches(0.9),Inches(2.4),Inches(8.5),Inches(1.6); color(ph,'FFFFFF',4400)
        elif ph.placeholder_format.type in (4,2): ph.left,ph.top,ph.width,ph.height=Inches(0.9),Inches(4.1),Inches(7),Inches(0.8); color(ph,'FFFFFF',2000)
st=m._element.find(f'{{{P}}}txStyles')
d=st.find(f'{{{P}}}titleStyle/{{{A}}}lvl1pPr'); d.set('algn','l'); d.find(f'{{{A}}}defRPr').set('sz','2800'); d.find(f'{{{A}}}defRPr').set('b','1')
d=st.find(f'{{{P}}}bodyStyle/{{{A}}}lvl1pPr/{{{A}}}defRPr'); d.set('sz','2000')
x=prs.slides._sldIdLst[0]; prs.part.drop_rel(x.rId); prs.slides._sldIdLst.remove(x)
s=prs.slides.add_slide(title); s.shapes.title.text='中期計画のご説明'; s.placeholders[1].text='2027 年 1 月　経営企画部'
def page(h,lines):
    s=prs.slides.add_slide(content); s.shapes.title.text=h; s.placeholders[1].text='\n'.join(lines); return s
page('今期のふり返り',['売上は前年より 12% 増えました','新しいお客様が 38 社増えました','問い合わせの返事が早くなりました'])
s=prs.slides.add_slide(sec); s.shapes.title.text='1. 来期の方針'; s.placeholders[1].text='何に力を入れるか'
page('3 つの柱',['商品をしぼる','店舗と通販をつなぐ','人を育てる'])
page('進め方',['4 月までに体制を決める','6 月に試しの店舗を開く','9 月に全店へ広げる'])
page('お願いしたいこと',['予算の承認','担当者の選任'])
prs.save('/tmp/fx/raw.pptx')
# テーマの色・書体を書き換える
zi=zipfile.ZipFile('/tmp/fx/raw.pptx'); zo=zipfile.ZipFile('/tmp/fx/sample-brand.pptx','w',zipfile.ZIP_DEFLATED)
cols=dict(dk1='18343C',lt1='FFFFFF',dk2='3E5A60',lt2='F2F7F5',accent1='007A5E',accent2='F2A61E',accent3='2C6FA8',accent4='8AA39B',accent5='C75B39',accent6='6B5B95')
for i in zi.infolist():
    d=zi.read(i.filename)
    if re.match(r'ppt/theme/theme1.xml',i.filename):
        t=d.decode()
        for k,v in cols.items(): t=re.sub(rf'<a:{k}>.*?</a:{k}>',f'<a:{k}><a:srgbClr val="{v}"/></a:{k}>',t,flags=re.S)
        t=re.sub(r'(<a:(?:major|minor)Font>\s*<a:latin typeface=")[^"]*("[^>]*/>\s*<a:ea typeface=")[^"]*',r'\1Noto Sans JP\2Noto Sans JP',t); d=t.encode()
    zo.writestr(i,d)
zo.close()
