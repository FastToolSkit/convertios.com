import subprocess,tempfile,pathlib,sys
outputs={'mp3':['-c:a','libmp3lame','-b:a','192k'],'wav':['-c:a','pcm_s16le'],'flac':['-c:a','flac'],'ogg':['-c:a','libvorbis','-q:a','5'],'opus':['-c:a','libopus','-b:a','128k'],'m4a':['-c:a','aac','-b:a','192k'],'aac':['-c:a','aac','-b:a','192k','-f','adts'],'aiff':['-c:a','pcm_s16be'],'wma':['-c:a','wmav2','-b:a','192k']}
with tempfile.TemporaryDirectory() as work:
    p=pathlib.Path(work);source=p/'sample.wav'
    r=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','1','-c:a','pcm_s16le',str(source)],capture_output=True,text=True)
    assert r.returncode==0,r.stderr
    for ext,args in outputs.items():
        target=p/('converted.'+ext)
        r=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-i',str(source),'-map','0:a:0','-vn',*args,str(target)],capture_output=True,text=True)
        if r.returncode: print('FAIL',ext,r.stderr[:300]);continue
        probe=subprocess.run(['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=codec_name','-of','default=noprint_wrappers=1',str(target)],capture_output=True,text=True)
        print(ext,target.stat().st_size,probe.stdout.strip(),'PASS' if probe.returncode==0 else 'FAIL')
