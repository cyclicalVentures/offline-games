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
    this.hidden = false;
    this.remoteAway = false;
    this.backupAttempts = 0;
    this.pending = null;
    this.pc = null;
    this.channel = null;
    this.needCamera = false;
    this.problem = "";
  }

  get stopped() { return this.lifetime.signal.aborted; }
  get ready() {
    return !this.stopped && this.stage === "linked" && !this.hidden && !this.remoteAway && this.channel?.readyState === "open";
  }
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
        if (this.stopped || pc !== this.pc || this.role !== "join" || this.channel || channel.label !== "decklink") channel.close();
        else this.attachChannel(channel);
      };
      if (this.role === "host") this.attachChannel(pc.createDataChannel("decklink", { ordered: true }));
      else await pc.setRemoteDescription(this.offer.description);
      const description = this.role === "host" ? await pc.createOffer() : await pc.createAnswer();
      if (this.stopped) return;
      await pc.setLocalDescription(description);
      await gatherCandidates(pc, this.lifetime.signal);
      if (this.stopped || this.everOpened) return;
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
    const timer = this.connectionTimer = setTimeout(() => {
      if (this.connectionTimer === timer) this.fail(unreachable);
    }, ms);
  }

  watch(pc) {
    pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => {
      if (pc === this.pc) this.checkTransport();
    };
  }

  prepareStandby(generation) {
    if (this.standby || this.stopped || (!generation && (this.role !== "host" || this.hidden || this.remoteAway || this.stage !== "linked"))) return;
    const failed = reason => {
      this.log(reason);
      this.standby = null;
      if (this.stage === "reconnecting" && this.channel?.readyState === "closed") return this.recover(true);
      this.changed();
      if (++this.backupAttempts <= 4 && this.role === "host") {
        clearTimeout(this.backupTimer);
        this.backupTimer = setTimeout(() => this.prepareStandby(), this.backupAttempts * 1500);
      }
    };
    try {
      this.standby = new Standby(generation ?? crypto.randomUUID(), this.role === "host", this.channel, () => {
        this.backupAttempts = 0;
        this.log("Backup verified");
        this.changed();
      }, (pc, channel) => {
        const old = this.pc;
        this.log("Switched to backup");
        this.standby = null;
        this.stage = "reconnecting";
        this.clearPing();
        this.cancelRecovery();
        clearTimeout(this.awayTimer);
        this.pc = pc;
        this.watch(pc);
        this.attachChannel(channel);
        old.close();
        this.changed();
      }, failed);
    } catch { failed("Backup unavailable"); }
  }

  visibility(hidden) {
    if (this.stopped || this.hidden === hidden) return;
    this.hidden = hidden;
    this.log(hidden ? "Page hidden" : "Page visible");
    if (this.channel?.readyState === "open") {
      try { this.channel.send(hidden ? "away" : "back"); } catch { /* Probe on return. */ }
    }
    this.cancelRecovery();
    this.clearPing();
    clearTimeout(this.awayTimer);
    if (hidden) return;
    this.remoteAway = false;
    this.resumeProbe();
  }

  resumeProbe() {
    if (this.hidden || this.stopped) return;
    if (this.channel?.readyState !== "open") return this.recover(true);
    this.stage = "reconnecting";
    this.changed();
    this.clearPing();
    this.ping();
  }

  cancelRecovery() {
    clearTimeout(this.recovery?.timer);
    clearInterval(this.recovery?.retry);
    this.recovery = null;
    this.standby?.cancelActivation();
  }

  recover(lost) {
    if (this.stopped) return;
    if (!this.everOpened) return this.fail(unreachable);
    if (this.stage !== "reconnecting") {
      this.clearPing();
      this.stage = "reconnecting";
      this.latency = null;
      this.changed();
    }
    if (this.hidden || this.stopped) return;
    if (lost && !this.standby && ["closed","closing"].includes(this.channel?.readyState))
      return this.fail("Both Wi-Fi connections closed. Open the same game and pair again.");
    // A failure can accelerate the initial wait, but repeated events cannot extend the deadline.
    if (this.recovery && (!lost || this.recovery.lost)) return;
    this.cancelRecovery();
    const recovery = this.recovery = { lost };
    const current = () => this.recovery === recovery && !this.stopped && !this.hidden && this.stage === "reconnecting";
    // A remote page may be suspended for longer than ICE's own timeout.
    const delay = this.remoteAway ? 60000 : lost ? 0 : 10000;
    recovery.timer = setTimeout(() => {
      if (!current()) return;
      recovery.lost = true;
      recovery.timer = setTimeout(() => {
        if (current()) this.fail("No reply on either Wi-Fi connection. Open the game on both phones and pair again.");
      }, 20000);
      // Traffic can resume without another ICE state change. Keep testing both paths.
      const probe = () => {
        if (!current()) return;
        this.ping();
        this.standby?.activate();
      };
      recovery.retry = setInterval(probe, 4000);
      probe();
    }, delay);
  }

  checkTransport() {
    if (this.stopped || !this.pc) return;
    const pc = this.pc;
    this.log("RTC " + pc.connectionState + " / ICE " + pc.iceConnectionState);
    if (pc.connectionState === "failed" || pc.iceConnectionState === "failed") {
      this.recover(true);
    } else if (pc.connectionState === "disconnected" || pc.iceConnectionState === "disconnected") {
      if (this.everOpened) this.recover(false);
    } else if (this.stage === "reconnecting" && this.channel?.readyState === "open" &&
        (pc.connectionState === "connected" || ["connected", "completed"].includes(pc.iceConnectionState))) {
      this.ping();
    }
  }

  attachChannel(channel) {
    this.channel = channel;
    const open = () => {
      if (channel !== this.channel || this.stopped) return;
      this.everOpened = true;
      this.stage = this.stage === "reconnecting" ? "reconnecting" : "verifying";
      this.remoteAway = false;
      this.ping();
    };
    channel.onopen = open;
    channel.onmessage = event => { if (channel === this.channel) this.receive(event.data); };
    channel.onclose = channel.onerror = () => {
      if (channel === this.channel && !this.stopped) {
        this.log("Primary channel interrupted");
        this.clearPing();
        this.recover(true);
      }
    };
    if (channel.readyState === "open") open();
  }

  linkOpened() {
    if (this.stopped || this.hidden || this.remoteAway || this.channel?.readyState !== "open") return;
    clearTimeout(this.connectionTimer);
    this.connectionTimer = undefined;
    clearTimeout(this.replyTimer);
    this.cancelRecovery();
    clearTimeout(this.heartbeat);
    this.heartbeat = setTimeout(() => this.ping(), 15000);
    if (this.stage === "linked") return;
    if (this.stage === "reconnecting") this.standby?.recheck();
    this.stage = "linked";
    this.code = "";
    this.log("Two-way Wi-Fi verified");
    this.prepareStandby();
    this.changed();
  }

  ping(attempt = 1) {
    if (this.stopped || this.hidden || this.remoteAway || this.channel?.readyState !== "open" || this.pending) return;
    const id = newId();
    try { this.channel.send(JSON.stringify({ type: "ping", id })); }
    catch { this.recover(true); return; }
    const timeout = setTimeout(() => {
      if (this.stopped || this.pending?.id !== id) return;
      this.pending = null;
      this.log("Probe timeout " + attempt);
      if (attempt < 3) this.ping(attempt + 1);
      else this.recover(true);
    }, 4000);
    this.pending = { id, timeout };
  }

  receive(data) {
    if (this.stopped || typeof data !== "string") return;
    if (data.startsWith("standby:")) {
      const msg = Standby.parse(data);
      if (!msg) return;
      if (this.role === "join" && msg.description?.type === "offer" && msg.generation !== this.standby?.generation) {
        this.standby?.close();
        this.standby = null;
        this.prepareStandby(msg.generation);
      }
      this.standby?.receive(msg);
      return;
    }
    if (data.length > 256) return;
    if (data === "away" || data === "back") {
      this.remoteAway = data === "away";
      this.log(this.remoteAway ? "Peer away" : "Peer returned");
      this.clearPing();
      clearTimeout(this.awayTimer);
      if (this.remoteAway) {
        const timer = this.awayTimer = setTimeout(() => {
          if (this.awayTimer !== timer || !this.remoteAway || this.stopped) return;
          this.remoteAway = false;
          this.resumeProbe();
        }, 60000);
        this.cancelRecovery();
        if (this.stage === "reconnecting") this.recover(false);
        this.changed();
      } else this.resumeProbe();
      return;
    }
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (!message || typeof message !== "object") return;
    if (message.type === "bye") {
      this.fail("The other phone left the table. Pair again when it returns.", "Session ended");
      return;
    }
    if (typeof message.id !== "string" || !/^[a-f0-9]{16}$/.test(message.id)) return;
    if (message.type === "ping" && this.channel?.readyState === "open") {
      try { this.channel.send(JSON.stringify({ type: "pong", id: message.id })); }
      catch { this.recover(true); }
      if (this.stage === "reconnecting") this.ping();
    } else if (message.type === "pong" && this.pending?.id === message.id) {
      this.clearPing();
      this.linkOpened();
    }
  }


  clearPing() {
    clearTimeout(this.heartbeat);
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
    this.log(title + ". " + message);
    this.close();
    this.changed();
  }

  close(announce = false) {
    if (this.stopped) return;
    this.lifetime.abort();
    clearTimeout(this.backupTimer);
    clearTimeout(this.awayTimer);
    this.cancelRecovery();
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
