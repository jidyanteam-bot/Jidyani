package com.ccsd.stock;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.AssetManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.util.Log;

import androidx.annotation.RequiresPermission;

import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineStream;
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig;
import com.k2fsa.sherpa.onnx.SileroVadModelConfig;
import com.k2fsa.sherpa.onnx.Vad;
import com.k2fsa.sherpa.onnx.VadModelConfig;

import org.json.JSONArray;

import java.util.Arrays;

/** Arabic speech recognition on the phone itself. The model is inside the app: no sound leaves the device. */
final class Speech {

    interface Events { void on(String type, String value); }

    private static final int RATE = 16000, FRAME = 512;
    private final AssetManager assets;
    private OfflineRecognizer recognizer;
    private VadModelConfig voice;
    private volatile Thread running;

    Speech(Context c) { assets = c.getApplicationContext().getAssets(); }

    private synchronized void load() {
        if (recognizer != null) return;
        OfflineTransducerModelConfig t = new OfflineTransducerModelConfig();
        t.setEncoder("ai/encoder.int8.onnx");
        t.setDecoder("ai/decoder.int8.onnx");
        t.setJoiner("ai/joiner.int8.onnx");
        OfflineModelConfig m = new OfflineModelConfig();
        m.setTransducer(t);
        m.setTokens("ai/tokens.txt");
        m.setModelType("nemo_transducer");
        m.setNumThreads(Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
        OfflineRecognizerConfig c = new OfflineRecognizerConfig();
        c.setModelConfig(m);
        SileroVadModelConfig s = new SileroVadModelConfig();
        s.setModel("ai/silero_vad.onnx");
        s.setThreshold(0.4f);
        s.setMinSilenceDuration(0.6f);
        s.setMinSpeechDuration(0.12f);
        s.setWindowSize(FRAME);
        VadModelConfig v = new VadModelConfig();
        v.setSileroVadModelConfig(s);
        v.setSampleRate(RATE);
        voice = v;
        recognizer = new OfflineRecognizer(assets, c);
    }

    /** One utterance to text. Quiet voices are amplified; a short word needs silence around it to be understood. */
    private synchronized String recognise(float[] a, float volume, float around) {
        load();
        float max = 1e-4f;
        for (float x : a) max = Math.max(max, Math.abs(x));
        float gain = Math.min(20f, volume / max);
        int pad = Math.round(RATE * around);
        float[] b = new float[a.length + 2 * pad];
        for (int i = 0; i < a.length; i++) b[pad + i] = a[i] * gain;
        OfflineStream st = recognizer.createStream();
        try {
            st.acceptWaveform(b, RATE);
            recognizer.decode(st);
            return recognizer.getResult(st).getText().trim();
        } finally { st.release(); }
    }

    /** before and after in seconds, volume, silence around, speed. Chosen on 134 recordings of real speakers saying one digit. */
    private static final float[][] CUTS = {{0, 0, .7f, .5f, 1}, {.25f, .1f, .7f, .5f, 1}, {.1f, .2f, .7f, 1, 1}, {.4f, .3f, .5f, .3f, 1}, {.15f, .1f, .7f, .5f, 1.15f}, {.15f, .1f, .7f, .7f, .9f}};

    /**
     * The same utterance heard in slightly different ways. One short word such as "ستة" is easily missed, and a second
     * look at it often finds it: 52% of single digits with one reading, 74% with six, and none understood wrongly.
     */
    JSONArray readings(float[] a, int from, int to) {
        JSONArray out = new JSONArray();
        String first = null;
        for (float[] c : CUTS) {
            float[] x = Arrays.copyOfRange(a, Math.max(0, from - Math.round(c[0] * RATE)), Math.min(a.length, to + Math.round(c[1] * RATE)));
            if (c[4] != 1) {
                float[] y = new float[Math.round(x.length * c[4])];
                for (int i = 0; i < y.length; i++) { float p = i / c[4]; int j = Math.min((int) p, x.length - 2); y[i] = x[j] + (x[j + 1] - x[j]) * Math.min(1, p - j); }
                x = y;
            }
            String t = recognise(x, c[2], c[3]);
            out.put(t);
            if (first == null) first = t; else if (out.length() == 2 && !t.isEmpty() && t.equals(first)) break; // clear enough
        }
        return out;
    }

    /** Listens until stop(): "ready", "level" 0..100, "busy", and "text" with the readings of each thing said. */
    @RequiresPermission(Manifest.permission.RECORD_AUDIO)
    void start(Events ev) {
        stop();
        Thread t = new Thread(() -> listen(ev), "speech");
        running = t;
        t.start();
    }
    @SuppressLint("MissingPermission")
    private void listen(Events ev) {
        Thread me = Thread.currentThread();
        AudioRecord mic = null;
        Vad vad = null;
        try {
            load();
            int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE * 2 * 4);
            mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
            mic.startRecording();
            if (mic.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException("mic");
            vad = new Vad(assets, voice);
            ev.on("ready", "");
            short[] raw = new short[FRAME];
            int n = 0, total = 0;
            float[] past = new float[RATE * 15]; // the newest 15 seconds
            while (running == me) {
                int got = 0;
                while (got < FRAME) { int r = mic.read(raw, got, FRAME - got); if (r <= 0) throw new IllegalStateException("mic"); got += r; }
                float[] f = new float[FRAME];
                float max = 0;
                for (int i = 0; i < FRAME; i++) { f[i] = raw[i] / 32768f; max = Math.max(max, Math.abs(f[i])); }
                System.arraycopy(past, FRAME, past, 0, past.length - FRAME);
                System.arraycopy(f, 0, past, past.length - FRAME, FRAME);
                total += FRAME;
                vad.acceptWaveform(f);
                if (++n % 3 == 0) ev.on("level", String.valueOf(Math.min(100, Math.round(max * 220))));
                while (!vad.empty()) {
                    int from = (int) (vad.front().getStart() - (total - past.length)), to = from + vad.front().getSamples().length;
                    vad.pop();
                    ev.on("busy", "");
                    JSONArray text = readings(past, Math.max(0, from), Math.min(past.length, to));
                    if (running == me) ev.on("text", text.toString());
                }
            }
        } catch (Throwable e) { // also an unsupported processor or too little memory
            Log.w("CCSD", "speech", e);
            if (running == me) ev.on("error", String.valueOf(e.getMessage()));
        } finally {
            if (mic != null) mic.release();
            if (vad != null) vad.release();
        }
    }
    void stop() {
        Thread t = running;
        running = null;
        if (t != null && t != Thread.currentThread()) try { t.join(1500); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
    }
    /** Gives the model's memory back. */
    synchronized void release() {
        if (running != null || recognizer == null) return;
        recognizer.release(); recognizer = null;
    }
}
