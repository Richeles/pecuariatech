"""Montagem sem música. WAVs de locutora opcionalmente substituem a síntese."""
import json, subprocess, textwrap, math
from pathlib import Path
import soundfile as sf
import numpy as np
from PIL import Image, ImageDraw, ImageFont

steps=json.loads(Path("frames/steps.json").read_text())
fps=24
rate=24000
parts=[]
subs=["WEBVTT",""]
def stamp(t):
    return f"00:{int(t//60):02d}:{t%60:06.3f}"
def narrar(i,text):
    wav=Path(f"locucao/{i:02}.wav")
    if wav.exists():
        audio,sr=sf.read(wav)
    else:
        global engine,g2p
        if not engine:
            from kokoro_onnx import Kokoro
            from misaki.espeak import EspeakG2P
            engine=Kokoro("kokoro-v1.0.onnx","voices-v1.0.bin")
            g2p=EspeakG2P(language="pt-br")
        phones,_=g2p(text)
        audio,sr=engine.create(phones,"pf_dora",speed=0.97,is_phonemes=True)
    assert sr==rate and audio.ndim==1 and np.max(np.abs(audio))>0.01
    return audio
engine=None
for i,s in enumerate(steps):
    a=narrar(i,s["text"])
    count=math.ceil((len(a)/rate+.85)*fps)
    start=sum(map(len,parts))/rate
    s["text"]=s["text"].replace("cê ésse vê","CSV").replace("Motor pi.","Motor π.").replace("A dezessete","A17")
    s["frames"]=count
    subs.extend([stamp(start)+" --> "+stamp(start+count/fps),s["text"],""])
    parts.append(np.pad(a,(6000,count*1000-len(a)-6000)))
sf.write("nura.wav",np.concatenate(parts),rate)
Path("aula.vtt").write_text("\n".join(subs))
font=ImageFont.truetype("DejaVuSans.ttf",30)
bold=ImageFont.truetype("DejaVuSans-Bold.ttf",23)
proc=subprocess.Popen(["ffmpeg","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s","1280x960","-r",str(fps),"-i","-","-i","nura.wav","-c:v","libx264","-preset","veryfast","-crf","24","-pix_fmt","yuv420p","-af","loudnorm=I=-16:TP=-1.5:LRA=9","-c:a","aac","-b:a","80k","-movflags","+faststart","aula.mp4"],stdin=subprocess.PIPE)
px,py=70,120
for i,s in enumerate(steps):
    base=Image.new("RGB",(1440,1080),"#092d25")
    base.paste(Image.open(f"frames/{i}.png").convert("RGB"))
    d=ImageDraw.Draw(base)
    d.text((52,921),f"NURA    /    REBANHO     •     {i+1:02} DE 10      |      SIMULAÇÃO",font=bold,fill="#95efd1")
    d.multiline_text((52,964),"\n".join(textwrap.wrap(s["text"],72)),font=font,fill="white",spacing=8)
    x,y,w,h=[s[k] for k in ("x","y","width","height")]
    d.rounded_rectangle((x-6,y-5,x+w+6,y+h+5),10,outline="#ffdf76",width=4)
    # Enquadramento aproximado para leitura em telas pequenas
    scale=min(1.52,1310/(w+90))
    cw,ch=int(1440/scale),int(900/scale)
    left=max(0,min(1440-cw,int(x+w/2-cw/2)))
    top=max(0,min(900-ch,int(y+h/2-ch/2)))
    crop=base.crop((left,top,left+cw,top+ch))
    base.paste(crop.resize((1440,900),Image.Resampling.LANCZOS))
    x,y,w,h=(x-left)*1440/cw,(y-top)*900/ch,w*1440/cw,h*900/ch
    tx,ty=x+min(w*.74,280),y+h*.7
    for j in range(s["frames"]):
        frame=base.copy()
        draw=ImageDraw.Draw(frame)
        u=min(1,j/16)
        t=u*u*(3-2*u)
        a,b=px+(tx-px)*t,py+(ty-py)*t
        if 16<=j<30:
            r=9+(j-16)*2
            draw.ellipse((a-r,b-r,a+r,b+r),outline="#ffdf76",width=3)
        draw.polygon([(a,b),(a+4,b+33),(a+12,b+24),(a+21,b+40),(a+28,b+36),(a+19,b+20),(a+31,b+18)],fill="white",outline="black",width=2)
        draw.rectangle((0,1072,1440*(i+j/s["frames"])/len(steps),1080),fill="#66ebbe")
        proc.stdin.write(frame.resize((1280,960),Image.Resampling.BILINEAR).tobytes())
    px,py=tx,ty
proc.stdin.close()
assert proc.wait()==0

# Reutiliza os roteiros da biblioteca do servidor. A amostra de revisão fica cifrada.
src=Path("app/dashboard/educadora/acoes.ts").read_text()
rows=[json.loads(line.strip().rstrip(",")) for line in src.splitlines() if line.startswith("  [") and line[3].isdigit()]
assert len(rows)==16
Path("estudio").mkdir(exist_ok=True)
for n,(nivel,titulo,*frases) in enumerate(rows,1):
    audio=[]
    captions=["WEBVTT",""]
    for i,frase in enumerate(frases):
        fala=frase.replace("π","pi").replace("CSV","cê ésse vê").replace("CFO","cê éfe ó").replace("RTV","érre tê vê").replace("NURA","Nura").replace("Dashboard","painel").replace("285","duzentos e oitenta e cinco").replace("300","trezentos").replace("30 dias","trinta dias")
        voz=narrar(100+n*3+i,fala)
        t=sum(map(len,audio))/rate
        audio.append(np.pad(voz,(3600,14400)))
        captions.extend([stamp(t)+" --> "+stamp(t+len(audio[-1])/rate),frase,""])
    sf.write('voz.wav',np.concatenate(audio),rate)
    name=f"estudio/{n:02}"
    subprocess.run(["ffmpeg","-loglevel","error","-i","voz.wav","-af","loudnorm=I=-16:TP=-1.5:LRA=9","-ar","24000","-b:a","64k","-metadata","title="+titulo,name+".mp3"],check=True)
    Path(name+".vtt").write_text("\n".join(captions))
Path("estudio/indice.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
