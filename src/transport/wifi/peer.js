import { includesLocalAddress, makeCode, newId } from "./signaling.js";
import { Standby } from "./standby";

const unreachable = "The devices did not complete a direct connection. Check that both are on the same Wi-Fi, allow local network access, and try fresh codes. Guest isolation or local address filtering can also prevent a link.";

function gatherCandidates(pc, signal) {
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", changed);
      signal.removeEventListener("abort", finish);
      if (signal.aborted) reject(new DOMException("Session ended", "AbortError"));
      else resolve();
    };
    const changed = () => { if (pc.iceGatheringState === "complete") finish(); };
    const timer = setTimeout(finish, 12000);
    pc.addEventListener("icegatheringstatechange", changed);
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted || pc.iceGatheringState === "complete") finish();
  });
}

export class PeerSession {
  constructor(role, offer, changed, log) {
    this.role = role;
    this.offer = offer;
    this.id = offer?.id ?? newId();
    this.changed = changed;
    this.log = log;
    this.lifetime = new AbortController();
    this.stage = "gathering";
    this.code = "";
    this.sent = 0;
    this.replies = 0;
    this.latency = null;
    this.lastResult = "";
    this.route = "";
    this.pending = null;
    this.pc = null;
    this.channel = null;
    this.needCamera = false;
    this.problem = "";
  }

  get stopped() { return this.lifetime.signal.aborted; }
  get shortId() { return this.id.slice(-6).toUpperCase(); }

  async start(withCamera = false) {
    let permissionStream;
    try {
      this.changed();
      if (withCamera) {
        try {
          permissionStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          this.needCamera = true;
          throw new Error("Camera access was unavailable. Check the browser’s camera and local network permissions, then try again.");
        }
      }
      if (this.stopped) return;
      // Only interface candidates are gathered. There is no signaling, STUN or TURN service.
      const pc = this.pc = new RTCPeerConnection({ iceServers: [], iceTransportPolicy: "all", bundlePolicy: "max-bundle" });
      this.watch(pc);
      pc.ondatachannel = ({ channel }) => {
        if (this.role !== "join" || this.channel || channel.label !== "decklink") channel.close();
        else this.attachChannel(channel);
      };
      if (this.role === "host") this.attachChannel(pc.createDataChannel("decklink", { ordered: true }));
      else await pc.setRemoteDescription(this.offer.description);
      const description = this.role === "host" ? await pc.createOffer() : await pc.createAnswer();
      if (this.stopped) return;
      await pc.setLocalDescription(description);
      await gatherCandidates(pc, this.lifetime.signal);
      if (this.stopped || this.stage === "linked") return;
      if (!includesLocalAddress(pc.localDescription?.sdp ?? "")) {
        this.needCamera = Boolean(navigator.mediaDevices?.getUserMedia);
        throw new Error("The browser supplied no local address. Check Wi-Fi and local network permission. Some browsers expose local addresses after camera permission is granted.");
      }
      this.code = makeCode(this.id, pc.localDescription);
      this.stage = this.role === "host" ? "offer" : "answer";
      this.log(this.role === "host" ? "Host code ready. Waiting for the other device." : "Reply code ready. Show it to the host.");
      if (this.stage === "answer") {
        this.replyTimer = setTimeout(() => {
          if (this.stopped || this.stage !== "answer") return;
          this.waitingForHost = true;
          this.log("Still waiting for a link. Check that the host read this reply.", "warn");
          this.changed();
        }, 45000);
      }
      this.changed();
    } catch (error) {
      if (!this.stopped) this.fail(error instanceof Error && error.name === "Error" ? error.message : "The browser could not prepare a local data channel. Check local network permission and try fresh codes.");
    } finally {
      permissionStream?.getTracks().forEach(track => track.stop());
    }
  }

  async acceptAnswer(packet) {
    if (this.stopped || this.stage !== "offer" || packet.id !== this.id) return;
    this.stage = "connecting";
    this.code = "";
    this.log("Reply accepted. Looking for a direct network route.");
    this.changed();
    this.armDeadline(35000);
    try { await this.pc.setRemoteDescription(packet.description); }
    catch { if (!this.stopped) this.fail("The browser could not apply this reply. Start a new session and exchange both codes again."); }
  }

  armDeadline(ms) {
    clearTimeout(this.connectionTimer);
    this.connectionTimer = setTimeout(() => this.fail(unreachable), ms);
  }

  watch(pc) {
    pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => {
      if (pc === this.pc) this.checkTransport();
    };
  }

  prepareStandby() {
    if (this.standby || this.stopped) return;
    try {
      this.standby = new Standby(this.role === "host", this.channel, (pc, channel) => {
        const old = this.pc;
        this.standby = null;
        this.stage = "reconnecting";
        this.pc = pc;
        this.watch(pc);
        this.attachChannel(channel);
        old.close();
      }, () => {
        this.standby = null;
        if (this.channel.readyState === "closed") this.fail(unreachable);
      });
    } catch { /* Use the original route if a second connection is unavailable. */ }
  }

  visibility(hidden) {
    if (this.stopped) return;
    this.hidden = hidden;
    if (this.channel?.readyState === "open") {
      try { this.channel.send(hidden ? "away" : "back"); } catch { /* The route may already be down. */ }
    }
    if (hidden) {
      clearTimeout(this.recoveryTimer);
      this.clearPing();
      return;
    }
    this.checkTransport();
    if (this.stage === "reconnecting") this.recover(true);
    else this.ping();
  }

  recover(lost) {
    if (this.stopped) return;
    if (this.stage !== "linked" && this.stage !== "reconnecting") return this.fail(unreachable);
    if (lost && !this.standby && this.channel?.readyState === "closed") return this.fail(unreachable);
    if (this.stage !== "reconnecting") {
      this.clearPing();
      this.stage = "reconnecting";
      this.latency = null;
      this.changed();
    }
    clearTimeout(this.recoveryTimer);
    if (this.hidden || !this.standby) return;
    // Brief interruptions normally repair themselves. A closed channel needs a new route.
    this.recoveryTimer = setTimeout(() => this.standby?.activate(), this.remoteAway ? 3000 : lost ? 0 : 4500);
  }

  checkTransport() {
    if (this.stopped || !this.pc) return;
    const pc = this.pc;
    if (pc.connectionState === "failed" || pc.iceConnectionState === "failed") {
      this.recover(true);
    } else if (pc.connectionState === "disconnected" || pc.iceConnectionState === "disconnected") {
      if (this.stage !== "linked") return;
      this.recover(false);
    } else if (this.stage === "reconnecting" && this.channel?.readyState === "open" &&
        (pc.connectionState === "connected" || ["connected", "completed"].includes(pc.iceConnectionState))) {
      this.linkOpened();
    }
  }

  attachChannel(channel) {
    this.channel = channel;
    channel.onopen = () => this.linkOpened();
    channel.onmessage = event => this.receive(event.data);
    channel.onclose = () => {
      if (channel === this.channel) this.recover(true);
    };
    channel.onerror = () => {
      if (channel === this.channel) this.recover(true);
    };
    if (channel.readyState === "open") this.linkOpened();
  }

  linkOpened() {
    if (this.stopped || this.stage === "linked") return;
    clearTimeout(this.connectionTimer);
    clearTimeout(this.replyTimer);
    clearTimeout(this.recoveryTimer);
    this.remoteAway = false;
    this.stage = "linked";
    this.code = "";
    this.log("Direct WebRTC data channel opened.", "good");
    this.prepareStandby();
    this.changed();
    this.readRoute();
    this.ping();
  }

  async readRoute() {
    try {
      const report = await this.pc.getStats();
      if (this.stopped) return;
      const entries = [...report.values()];
      const transport = entries.find(item => item.type === "transport" && item.selectedCandidatePairId);
      const pair = report.get(transport?.selectedCandidatePairId) ?? entries.find(item => item.type === "candidate-pair" && item.nominated && item.state === "succeeded");
      if (!pair) return;
      const local = report.get(pair.localCandidateId);
      const remote = report.get(pair.remoteCandidateId);
      if (!local?.candidateType || !remote?.candidateType) return;
      const protocol = (local.protocol ?? "").toUpperCase();
      this.route = [protocol, local.candidateType + " to " + remote.candidateType].filter(Boolean).join(" · ");
      this.changed();
    } catch { /* Candidate details are optional on some browsers. */ }
  }

  ping() {
    if (this.stopped || this.stage !== "linked" || this.channel?.readyState !== "open" || this.pending) return;
    const id = newId();
    const started = performance.now();
    try { this.channel.send(JSON.stringify({ type: "ping", id })); }
    catch { this.recover(true); return; }
    this.sent++;
    const timeout = setTimeout(() => {
      if (this.stopped || this.pending?.id !== id) return;
      this.pending = null;
      this.latency = null;
      this.lastResult = "timeout";
      this.recover(true);
    }, 5000);
    this.pending = { id, started, timeout };
    this.changed();
  }

  receive(data) {
    if (this.stopped || typeof data !== "string" || data.length > 256) return;
    if (data === "away" || data === "back") {
      this.remoteAway = data === "away";
      if (this.remoteAway) {
        this.clearPing();
        clearTimeout(this.recoveryTimer);
      } else if (this.stage === "reconnecting") this.linkOpened();
      return;
    }
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (!message || typeof message !== "object") return;
    if (message.type === "bye") {
      this.fail("The other device ended this session. Start again to make a new connection.", "Session ended");
      return;
    }
    if (typeof message.id !== "string" || !/^[a-f0-9]{16}$/.test(message.id)) return;
    if (message.type === "ping" && this.channel?.readyState === "open") {
      try { this.channel.send(JSON.stringify({ type: "pong", id: message.id })); }
      catch { this.recover(true); }
    } else if (message.type === "pong" && this.pending?.id === message.id) {
      this.latency = Math.max(0, performance.now() - this.pending.started);
      this.replies++;
      this.lastResult = "verified";
      this.clearPing();
      this.log("Ping reply received in " + this.latency.toFixed(1) + " ms.", "good");
      this.changed();
    }
  }

  clearPing() {
    clearTimeout(this.pending?.timeout);
    this.pending = null;
  }

  fail(message, title = "Connection unconfirmed") {
    if (this.stopped) return;
    // Two browsers can both supply .local candidates yet fail to resolve
    // each other. Offer the existing permission-based retry only on request.
    if (this.role === "host" && this.stage === "connecting" && message === unreachable &&
        navigator.mediaDevices?.getUserMedia && /\.local\s/i.test(this.pc?.localDescription?.sdp ?? "")) {
      this.needCamera = true;
      message = "No direct route. Check that both phones are on the same Wi-Fi. Camera access can help the browser find a local address. If you retry, the guest must cancel and scan your new code.";
    }
    this.stage = "failed";
    this.failureTitle = title;
    this.problem = message;
    this.log(title + ". " + message, "warn");
    this.close();
    this.changed();
  }

  close(announce = false) {
    if (this.stopped) return;
    this.lifetime.abort();
    clearTimeout(this.recoveryTimer);
    this.standby?.close();
    this.standby = null;
    clearTimeout(this.connectionTimer);
    clearTimeout(this.replyTimer);
    this.clearPing();
    if (announce && this.channel?.readyState === "open") {
      try { this.channel.send(JSON.stringify({ type: "bye" })); } catch { /* Already disconnected. */ }
    }
    this.code = "";
    this.channel?.close();
    this.pc?.close();
  }
}
