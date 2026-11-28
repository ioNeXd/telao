(function(){
  const local = new Map();
  window.__deliver = m => { const p = local.get(m.to); if (p) p._recv(m); };
  const rid = () => Math.random().toString(36).slice(2,8);
  class Emitter { constructor(){ this.h = {}; } on(e,f){ (this.h[e]=this.h[e]||[]).push(f); return this; } _emit(e,...a){ (this.h[e]||[]).slice().forEach(f=>f(...a)); } }
  class Conn extends Emitter {
    constructor(peer, remote, cid){ super(); this.provider=peer; this.peer=remote; this.cid=cid; this.open=false; this.closed=false; }
    _opened(){ this.open=true; this._emit('open'); }
    send(d){ if(!this.open) return; window.__send(this.peer,{to:this.peer,from:this.provider.id,kind:'data',cid:this.cid,data:JSON.parse(JSON.stringify(d))}); }
    close(){ if(this.closed) return; this.closed=true; this.open=false; window.__send(this.peer,{to:this.peer,from:this.provider.id,kind:'close',cid:this.cid}); this._emit('close'); }
    _remoteClose(){ if(this.closed) return; this.closed=true; this.open=false; this._emit('close'); }
  }
  
  class Call extends Emitter {
    constructor(peer,remote,cid,o){ super(); this.provider=peer; this.peer=remote; this.cid=cid; this.metadata=(o&&o.metadata)||{}; this.opts=o||{}; this.closed=false; this._pend=[]; this._hasRemote=false;
      const pc=this.peerConnection=new RTCPeerConnection({iceServers:[]});
      pc.onicecandidate=e=>{ if(e.candidate) this._sig({k:'ice',c:e.candidate.toJSON()}); };
      pc.ontrack=e=>{ if(!this._streamed){ this._streamed=true; this._emit('stream', e.streams[0]||new MediaStream([e.track])); } };
      pc.onconnectionstatechange=()=>{ if(pc.connectionState==='closed'||pc.connectionState==='failed') this._closeLocal(); };
    }
    _sig(m){ window.__send(this.peer,{to:this.peer,from:this.provider.id,kind:'sig',cid:this.cid,m}); }
    async _start(stream){ const pc=this.peerConnection; stream.getTracks().forEach(t=>pc.addTrack(t,stream)); const off=await pc.createOffer(); if(this.opts.sdpTransform) off.sdp=this.opts.sdpTransform(off.sdp); await pc.setLocalDescription(off); this._sig({k:'offer',sdp:off.sdp,meta:this.metadata}); }
    answer(stream,o){ this._answered=true; this._ansOpts=o||{}; this._doAnswer(); }
    async _doAnswer(){ if(!this._answered||!this._offer||this._answering) return; this._answering=true; const pc=this.peerConnection; await pc.setRemoteDescription({type:'offer',sdp:this._offer}); this._hasRemote=true; for(const c of this._pend) await pc.addIceCandidate(c).catch(()=>{}); this._pend=[]; const ans=await pc.createAnswer(); if(this._ansOpts.sdpTransform) ans.sdp=this._ansOpts.sdpTransform(ans.sdp); await pc.setLocalDescription(ans); this._sig({k:'answer',sdp:ans.sdp}); }
    async _signal(m){ const pc=this.peerConnection; if(m.k==='answer'){ await pc.setRemoteDescription({type:'answer',sdp:m.sdp}); this._hasRemote=true; for(const c of this._pend) await pc.addIceCandidate(c).catch(()=>{}); this._pend=[]; } else if(m.k==='ice'){ if(this._hasRemote) await pc.addIceCandidate(m.c).catch(()=>{}); else this._pend.push(m.c); } }
    _closeLocal(){ if(this.closed) return; this.closed=true; try{this.peerConnection.close();}catch{} this._emit('close'); }
    close(){ if(this.closed) return; this._sig({k:'close'}); this._closeLocal(); }
  }
  class Peer extends Emitter {
    constructor(a,b){ super(); let id=null, opts=b||{}; if(typeof a==='string') id=a; else opts=a||{};
      this.options=Object.assign({config:{}},opts); this.destroyed=false; this.disconnected=false; this.conns=new Map(); this.calls=new Map();
      this.id = id || ('p'+rid());
      window.__reg(this.id).then(ok=>{ if(!ok){ this._emit('error',{type:'unavailable-id'}); return; } if(this.destroyed){ window.__unreg(this.id); return; } local.set(this.id,this); setTimeout(()=>this._emit('open',this.id),20); }); }
    connect(to){ const cid='c'+rid(); const c=new Conn(this,to,cid); this.conns.set(cid,c);
      window.__send(to,{to,from:this.id,kind:'open',cid}).then(ok=>{ if(!ok) this._emit('error',{type:'peer-unavailable'}); }); return c; }
    call(to,stream,o){ const cid='k'+rid(); const c=new Call(this,to,cid,o); this.calls.set(cid,c); c._start(stream); return c; }
    destroy(){ if(this.destroyed) return; this.destroyed=true; for(const c of this.calls.values()) c.close(); for(const c of this.conns.values()) c.close(); local.delete(this.id); window.__unreg(this.id); }
    reconnect(){}
    _recv(m){
      if(m.kind==='open'){ const c=new Conn(this,m.from,m.cid); this.conns.set(m.cid,c); this._emit('connection',c); c._opened(); window.__send(m.from,{to:m.from,from:this.id,kind:'ack',cid:m.cid}); }
      else if(m.kind==='ack'){ const c=this.conns.get(m.cid); c&&c._opened(); }
      else if(m.kind==='data'){ const c=this.conns.get(m.cid); c&&c._emit('data',m.data); }
      else if(m.kind==='close'){ const c=this.conns.get(m.cid); c&&c._remoteClose(); }
      else if(m.kind==='sig'){ const mm=m.m; if(mm.k==='offer'){ const c=new Call(this,m.from,m.cid,{metadata:mm.meta}); c._offer=mm.sdp; this.calls.set(m.cid,c); this._emit('call',c); c._doAnswer(); } else if(mm.k==='close'){ const c=this.calls.get(m.cid); c&&c._closeLocal(); } else { const c=this.calls.get(m.cid); c&&c._signal(mm); } }
    }
  }
  window.Peer = Peer;
})();
