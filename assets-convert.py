import os,struct,json,io,sys
import numpy as np
from PIL import Image,ImageDraw
OUT=os.path.join(os.path.dirname(__file__),'dist','models')
os.makedirs(OUT,exist_ok=True)
for source,name in [(sys.argv[1],'kitten'),(sys.argv[2],'puppy')]:
 b=open(source,'rb').read();length=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+length]);bin=b[20+length+8:]
 def acc(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];n={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']];typ={5126:'<f4',5125:'<u4'}[a['componentType']]
  return np.frombuffer(bin,dtype=typ,count=a['count']*n,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n).copy()
 p,n,uv,ids=acc(0),acc(1),acc(2),acc(3).reshape(-1)
 v=j['bufferViews'][j['images'][0]['bufferView']];img=Image.open(io.BytesIO(bin[v['byteOffset']:v['byteOffset']+v['byteLength']])).convert('RGB');img.thumbnail((1024,1024));img.save(OUT+'/'+name+'.jpg',quality=84,optimize=True)
 # Original files' Y up; shift feet to y=0, scale to comfortable pet size.
 # Orientation corrected by asset runtime metadata after inspection.
 p[:,1]-=p[:,1].min();scale=1.86/p[:,1].max();p*=scale
 # 16-bit position, oct-like xyz normal, UV, uint16 indices. Keep original UV seams.
 # Position scale 8192/m supports values up to four world units.
 header=struct.pack('<4sII',b'KRM2',len(p),len(ids))
 out=header+np.round(p*8192).astype('<i2').tobytes()+np.round(np.clip(n,-1,1)*127).astype('i1').tobytes()+np.round(np.clip(uv,0,1)*65535).astype('<u2').tobytes()+ids.astype('<u2').tobytes()
 open(OUT+'/'+name+'.mesh','wb').write(out)
 print(name,len(p),len(ids)//3,'triangles',len(out),img.size)
