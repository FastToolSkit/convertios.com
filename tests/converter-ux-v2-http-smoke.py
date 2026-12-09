"""Local isolated backend HTTP acceptance: real FFmpeg bytes and error contracts."""
from pathlib import Path
import os, subprocess, tempfile, time, requests, sys, json, socket
ROOT=Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
env={**os.environ,"PORT":str(port),"MAX_ACTIVE_JOBS":"1"}
server=subprocess.Popen(["node","server.js"],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
base=f"http://127.0.0.1:{port}"
def run_ffmpeg(*args):
    p=subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-nostdin","-y",*args],capture_output=True,text=True,timeout=35)
    assert p.returncode==0,p.stderr
def probe(file,stream,keys):
    p=subprocess.run(["ffprobe","-v","error","-select_streams",stream,"-show_entries","stream="+keys,"-of","json",str(file)],capture_output=True,text=True,timeout=15)
    assert p.returncode==0,p.stderr
    return json.loads(p.stdout)["streams"][0]
def post(endpoint,filename,options):
    with open(filename,"rb") as f:
        return requests.post(base+endpoint,files={"file":(filename.name,f,"application/octet-stream")},data=options,timeout=60)
try:
    for _ in range(50):
        try:
            if requests.get(base+"/health",timeout=.5).status_code==200:break
        except requests.RequestException:time.sleep(.2)
    else:raise RuntimeError("Backend never started: "+server.stdout.read(1000).decode("utf8","replace"))
    with tempfile.TemporaryDirectory(prefix="convertios-ux-http-") as tmp:
        tmp=Path(tmp)
        audio=tmp/"input.wav";video=tmp/"input.avi"
        run_ffmpeg("-f","lavfi","-i","sine=frequency=720:sample_rate=44100","-t","2","-c:a","pcm_s16le",str(audio))
        run_ffmpeg("-f","lavfi","-i","testsrc2=size=640x360:rate=10","-f","lavfi","-i","sine=frequency=350:sample_rate=44100","-t","4","-c:v","mpeg4","-q:v","5","-c:a","mp3",str(video))
        r=post("/convert/video",video,{"format":"mp4","resolution":"480p","trimStart":"1","trimEnd":"2.5"})
        assert r.status_code==200,(r.status_code,r.text[:350])
        file=tmp/"converted.mp4";file.write_bytes(r.content);v=probe(file,"v:0","width,height,codec_name");assert v["codec_name"]=="h264";assert v["width"]<=854 and v["height"]<=480,v
        print("VIDEO HTTP 200; decoded",v)
        r=post("/convert/audio-formats",audio,{"format":"mp3","bitrate":"256"})
        assert r.status_code==200,(r.status_code,r.text[:350])
        file=tmp/"converted.mp3";file.write_bytes(r.content);a=probe(file,"a:0","codec_name,bit_rate");assert a["codec_name"]=="mp3"
        print("AUDIO HTTP 200; decoded",a)
        r=post("/convert/video",video,{"format":"mp4","resolution":"../../x"});assert r.status_code==400 and r.json()["code"]=="BAD_OPTIONS",r.text
        print("INVALID RESOLUTION -> 400 BAD_OPTIONS")
        r=post("/convert/video",video,{"format":"mp4","trimStart":"5","trimEnd":"2"});assert r.status_code==400 and r.json()["code"]=="BAD_OPTIONS",r.text
        print("INVALID TRIM -> 400 BAD_OPTIONS")
        r=post("/convert/audio-formats",audio,{"format":"flac","bitrate":"320"});assert r.status_code==400 and r.json()["code"]=="BAD_OPTIONS",r.text
        print("INVALID AUDIO BITRATE -> 400 BAD_OPTIONS")
        bad=tmp/"broken.avi";bad.write_bytes(b"not a media file")
        r=post("/convert/video",bad,{"format":"mp4"});assert r.status_code==422 and r.json()["code"]=="UNDECODABLE_MEDIA",(r.status_code,r.text)
        print("CORRUPT MEDIA -> 422 UNDECODABLE_MEDIA")
        r=post("/convert/audio-formats",audio,{"format":"wav"});assert r.status_code==200,(r.status_code,r.text)
        print("LEGACY AUDIO DEFAULT -> HTTP 200")
finally:
    server.terminate()
    try:server.wait(timeout=8)
    except subprocess.TimeoutExpired:server.kill()
