const db=require('./_db');
const {limitAnonymous}=require('./_project-auth');

const FORMATS=new Set(['shorts','pub','clip','film']);
const EMAIL=/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

module.exports=async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'METHOD_NOT_ALLOWED'});

  const body=req.body&&typeof req.body==='object'?req.body:{};
  // Honeypot: real visitors never fill this hidden field.
  if(String(body.website||'').trim())return res.status(200).json({ok:true});

  const email=String(body.email||'').trim().toLowerCase().slice(0,254);
  const formats=(Array.isArray(body.formats)?body.formats:[body.format])
    .map(f=>String(f||'').trim().toLowerCase())
    .filter(f=>FORMATS.has(f));
  const project=String(body.project||'').replace(/\s+/g,' ').trim().slice(0,600)||null;

  if(!EMAIL.test(email))return res.status(400).json({error:'INVALID_EMAIL'});
  if(!formats.length)return res.status(400).json({error:'INVALID_FORMAT'});
  if(!db.configured())return res.status(503).json({error:'DATABASE_NOT_CONFIGURED'});

  try{
    const limit=await limitAnonymous(req,'waitlist',8,3600);
    if(!limit.allowed){
      res.setHeader('Retry-After',String(limit.retryAfter||3600));
      return res.status(429).json({error:'RATE_LIMITED'});
    }
    for(const format of new Set(formats)){
      await db.query(
        "insert into clipfast_waitlist(email,format,project,source) values($1,$2,$3,'landing') "+
        "on conflict(email,format) do update set project=coalesce(excluded.project,clipfast_waitlist.project)",
        [email,format,project]
      );
    }
    return res.status(200).json({ok:true});
  }catch(error){
    console.error('waitlist error',error&&error.message);
    return res.status(500).json({error:'WAITLIST_FAILED'});
  }
};
