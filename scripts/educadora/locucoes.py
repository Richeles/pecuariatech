"""Montagem sem música. WAVs de locutora opcionalmente substituem a síntese."""
import json, subprocess, textwrap, math
from pathlib import Path
import soundfile as sf
import numpy as np
from PIL import Image, ImageDraw, ImageFont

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
# Reutiliza os roteiros da biblioteca do servidor. A amostra de revisão fica cifrada.
src=Path("app/dashboard/educadora/acoes.ts").read_text()
rows=[json.loads(line.strip().rstrip(",")) for line in src.splitlines() if line.startswith("  [") and line[3].isdigit()]
assert len(rows)==23
Path("estudio").mkdir(exist_ok=True)
for n,(nivel,titulo,*frases) in enumerate(rows,1):
    if n not in [22,23]: continue
    audio=[]
    captions=["WEBVTT",""]
    for i,frase in enumerate(frases):
        fala=frase.replace("pH","pê agá").replace("Meat Intelligence","Mít Intélidjens").replace("π","pi").replace("CSV","cê ésse vê").replace("CFO","cê éfe ó").replace("RTV","érre tê vê").replace("NURA","Nura").replace("Dashboard","painel").replace("285","duzentos e oitenta e cinco").replace("300","trezentos").replace("30 dias","trinta dias")
        voz=narrar(100+n*3+i,fala)
        t=sum(map(len,audio))/rate
        audio.append(np.pad(voz,(3600,14400)))
        captions.extend([stamp(t)+" --> "+stamp(t+len(audio[-1])/rate),frase,""])
    sf.write('voz.wav',np.concatenate(audio),rate)
    name=f"estudio/{n:02}"
    subprocess.run(["ffmpeg","-loglevel","error","-i","voz.wav","-af","loudnorm=I=-16:TP=-1.5:LRA=9","-ar","24000","-b:a","64k","-metadata","title="+titulo,name+".mp3"],check=True)
    Path(name+".vtt").write_text("\n".join(captions))
Path("estudio/indice.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
