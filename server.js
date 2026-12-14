import express from 'express';

const app = express();
app.use(express.json({ limit: '2mb' }));
const html = "<!doctype html>\n<html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Frutinhas Studio</title>\n<style>\n*{box-sizing:border-box}body{margin:0;background:linear-gradient(145deg,#fff1f5,#fff8e8);font-family:Arial,sans-serif;color:#342333;min-height:100vh;padding:24px 14px}.wrap{max-width:560px;margin:0 auto}.card{background:#fff;border-radius:24px;padding:24px;box-shadow:0 10px 35px #6b34551a}h1{text-align:center;color:#d63376;margin:4px 0 8px}p.sub{text-align:center;color:#806b7b;margin:0 0 24px}label{display:block;font-weight:700;margin:16px 0 8px}input,textarea,select{width:100%;padding:14px;border:1px solid #e5cbd8;border-radius:12px;font-size:16px;background:#fff}textarea{min-height:150px;resize:vertical}button{width:100%;border:0;border-radius:14px;background:#df3d80;color:white;font-weight:700;font-size:17px;padding:16px;margin-top:18px}button:disabled{opacity:.55}.hint{font-size:13px;color:#806b7b;line-height:1.45}.status{margin-top:16px;padding:14px;border-radius:12px;background:#fff1f6;display:none;line-height:1.5}a.video{display:block;margin-top:12px;color:#b51d60;font-weight:bold;overflow-wrap:anywhere}\n</style></head><body><main class=\"wrap\"><section class=\"card\"><h1>🍓 Frutinhas Studio 🍇</h1><p class=\"sub\">Transforme sua história em um vídeo vertical!</p>\n<label for=\"key\">Sua key da Agnes AI</label><input id=\"key\" type=\"password\" autocomplete=\"off\" placeholder=\"Cole sua key aqui\"><p class=\"hint\">A key é enviada ao servidor somente para solicitar e consultar seu vídeo. Não coloque sua key em arquivos do GitHub.</p>\n<label for=\"story\">Sua história</label><textarea id=\"story\" placeholder=\"Ex.: Mel descobre que Kevin estava escondendo um segredo...\"></textarea>\n<label for=\"seconds\">Duração do clipe</label><select id=\"seconds\"><option value=\"4\">4 segundos</option><option value=\"8\" selected>8 segundos</option><option value=\"12\">12 segundos</option></select>\n<button id=\"create\">CRIAR VÍDEO 🍓</button><div id=\"status\" class=\"status\" role=\"status\"></div></section></main>\n<script>\nconst $=id=>document.getElementById(id);let polling=false;\n$('create').addEventListener('click',async()=>{const apiKey=$('key').value.trim(),story=$('story').value.trim();if(!apiKey||!story){$('status').style.display='block';$('status').textContent='Coloque sua key e escreva sua história.';return}const btn=$('create');btn.disabled=true;$('status').style.display='block';$('status').textContent='Enviando sua história para a Agnes AI...';try{const r=await fetch('/api/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey,story,seconds:$('seconds').value})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Não foi possível criar o vídeo.');$('status').textContent='Pedido enviado! Aguardando a Agnes AI gerar o vídeo...';polling=true;while(polling){await new Promise(ok=>setTimeout(ok,5000));const s=await fetch('/api/status/'+encodeURIComponent(d.jobId));const x=await s.json();if(!s.ok)throw new Error(x.error||'Erro ao consultar o vídeo.');if(x.status==='completed'&&x.url){$('status').textContent='Seu vídeo está pronto!';const a=document.createElement('a');a.className='video';a.href=x.url;a.target='_blank';a.rel='noopener';a.textContent='▶ ASSISTIR / BAIXAR VÍDEO';$('status').appendChild(a);polling=false}else if(x.status==='failed'){throw new Error(x.error||'A Agnes AI não conseguiu gerar o vídeo.')}else{$('status').textContent='Gerando seu vídeo... isso pode levar alguns minutos.'}}}catch(e){polling=false;$('status').textContent=e.message}finally{btn.disabled=false}});\n</script></body></html>\n";
app.get('/', (_req, res) => res.type('html').send(html));

// Keep temporary job credentials only in server memory; never write keys to GitHub.
const jobs = new Map();
const MODEL = 'agnes-video-2.5-flash';
const BASE = 'https://apihub.agnes-ai.com';

app.post('/api/create', async (req, res) => {
  const { apiKey, story, seconds } = req.body || {};
  if (!apiKey || !story?.trim()) return res.status(400).json({ error: 'Coloque sua key e escreva a história.' });
  const duration = String([4, 8, 12].includes(Number(seconds)) ? Number(seconds) : 8);
  const prompt = `Create a vertical 9:16 animated 3D fruit soap-opera video. Use expressive anthropomorphic fruit characters with human-like bodies, faces, clothes and clear emotions. Show movement, gestures and cinematic camera motion. Story: ${story.trim()}. Keep character appearance consistent. No subtitles or text on screen.`;
  try {
    const response = await fetch(`${BASE}/v1/videos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, prompt, mode: 'text', seconds: duration, size: '720P', aspect_ratio: '9:16', n: 1 })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || data.message || 'A Agnes AI não aceitou o pedido. Confira sua key e os créditos.' });
    const videoId = data.video_id || data.id || data.task_id;
    if (!videoId) return res.status(502).json({ error: 'A Agnes AI não retornou o identificador do vídeo.' });
    const jobId = crypto.randomUUID();
    jobs.set(jobId, { apiKey, videoId });
    res.json({ jobId, message: 'Pedido enviado para a Agnes AI.' });
  } catch (e) {
    res.status(502).json({ error: 'Não consegui conectar à Agnes AI. Tente novamente.' });
  }
});

app.get('/api/status/:jobId', async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Pedido não encontrado. Tente criar o vídeo novamente.' });
  try {
    const url = `${BASE}/agnesapi?video_id=${encodeURIComponent(job.videoId)}&model_name=${encodeURIComponent(MODEL)}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${job.apiKey}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: data.message || 'Erro ao consultar o vídeo.' });
    const status = String(data.status || 'processing').toLowerCase();
    if (status === 'completed' && data.url) jobs.delete(req.params.jobId);
    if (status === 'failed') jobs.delete(req.params.jobId);
    res.json({ status, url: data.url || null, error: data.error || data.message || null });
  } catch (e) {
    res.status(502).json({ error: 'Falha ao consultar o andamento do vídeo.' });
  }
});

const port = process.env.PORT || 10000;
app.listen(port, '0.0.0.0', () => console.log(`Frutinhas Studio ouvindo na porta ${port}`));
