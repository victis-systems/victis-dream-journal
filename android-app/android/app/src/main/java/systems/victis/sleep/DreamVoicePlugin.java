package systems.victis.sleep;

import android.Manifest;
import android.content.pm.ApplicationInfo;
import android.content.res.AssetManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Speaks a dream into text, entirely on the phone.
 *
 * Records 16 kHz mono audio from the microphone, then runs Whisper (whisper.cpp, built from source in
 * src/main/cpp) over it. The model ships inside the app (assets/models), so nothing is downloaded and no
 * audio or text ever leaves the phone. The recording is kept only in memory and dropped once it's
 * written down.
 *
 * Methods for the page: start, stop (resolves { text, seconds }), cancel, status ({ state, seconds,
 * level, progress }) and info ({ available, modelReady }).
 */
@CapacitorPlugin(
    name = "DreamVoice",
    permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) }
)
public class DreamVoicePlugin extends Plugin {

    private static final String TAG = "DreamVoice";
    static final String MODEL_ASSET = "models/ggml-base.en-q5_1.bin";
    private static final int RATE = 16000;
    /** Ten minutes is plenty for one dream, and keeps memory use small (about 19 MB of samples). */
    private static final int MAX_SECONDS = 600;

    static {
        System.loadLibrary("dreamvoice");
    }

    static native long nativeLoadAsset(AssetManager assets, String name);
    static native String nativeTranscribe(long ctx, float[] pcm, int threads);
    static native int nativeProgress();
    static native void nativeCancel();
    static native void nativeFree(long ctx);

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Object lock = new Object();
    private volatile long ctx = 0;
    private volatile boolean loading = false;

    private AudioRecord recorder;
    private Thread recordThread;
    private volatile boolean recording = false;
    private volatile String state = "idle";
    private volatile float level = 0f;
    /** The loudest moment of the recording. Whisper invents words ("you", "Thank you.") for silence, so a
     *  recording that never got above a murmur is treated as empty instead. */
    private volatile float peak = 0f;
    private static final float SILENCE = 0.03f;
    private short[] samples = new short[RATE * 30];
    private volatile int count = 0;

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", true);
        r.put("modelReady", ctx != 0);
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micAnswered");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void micAnswered(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            begin(call);
        } else {
            call.reject("Victis Sleep needs the microphone to hear your dream. You can allow it in Android's settings for the app, or type the dream instead.");
        }
    }

    private void begin(PluginCall call) {
        synchronized (lock) {
            if (recording || "transcribing".equals(state)) {
                call.reject("Already listening.");
                return;
            }
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            try {
                recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE));
            } catch (SecurityException e) {
                call.reject("The microphone isn't allowed for Victis Sleep.");
                return;
            }
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                recorder.release();
                recorder = null;
                call.reject("The microphone is busy or unavailable. Close any other app using it and try again.");
                return;
            }
            count = 0;
            level = 0f;
            peak = 0f;
            recording = true;
            state = "recording";
            recorder.startRecording();
            recordThread = new Thread(this::readLoop, "DreamVoiceRecord");
            recordThread.start();
        }
        loadModelInBackground();
        call.resolve();
    }

    private void readLoop() {
        short[] buf = new short[RATE / 10];
        while (recording) {
            int n = recorder.read(buf, 0, buf.length);
            if (n <= 0) {
                // The microphone was taken away (the audio system restarted): stop reading, keep what was heard.
                if (n == AudioRecord.ERROR_DEAD_OBJECT) break;
                // Any other error would come straight back: wait a little instead of spinning the processor.
                try {
                    Thread.sleep(20);
                } catch (InterruptedException e) {
                    break;
                }
                continue;
            }
            long sum = 0;
            synchronized (lock) {
                if (count + n > samples.length) {
                    int grown = Math.min(Math.max(samples.length * 2, count + n), RATE * MAX_SECONDS);
                    if (grown <= samples.length) {
                        recording = false;
                        break;
                    }
                    short[] bigger = new short[grown];
                    System.arraycopy(samples, 0, bigger, 0, count);
                    samples = bigger;
                }
                int take = Math.min(n, samples.length - count);
                System.arraycopy(buf, 0, samples, count, take);
                count += take;
            }
            for (int i = 0; i < n; i++) sum += (long) buf[i] * buf[i];
            double rms = Math.sqrt(sum / (double) n) / 32768.0;
            level = (float) Math.min(1.0, rms * 6.0);
            if (level > peak) peak = level;
        }
    }

    private void stopRecorder() {
        recording = false;
        Thread t = recordThread;
        if (t != null) {
            try {
                t.join(1000);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        }
        recordThread = null;
        if (recorder != null) {
            try {
                recorder.stop();
            } catch (IllegalStateException ignored) {
            }
            recorder.release();
            recorder = null;
        }
        level = 0f;
    }

    @PluginMethod
    public void stop(PluginCall call) {
        final float[] pcm;
        final int n;
        synchronized (lock) {
            if (!"recording".equals(state)) {
                call.reject("Not listening.");
                return;
            }
            state = "transcribing";
        }
        final boolean silent = peak < SILENCE;
        stopRecorder();
        synchronized (lock) {
            n = silent ? 0 : count;
            pcm = new float[n];
            for (int i = 0; i < n; i++) pcm[i] = samples[i] / 32768.0f;
            samples = new short[RATE * 30];
            count = 0;
        }
        transcribe(call, pcm, n / (double) RATE);
    }

    private void transcribe(PluginCall call, float[] pcm, double seconds) {
        state = "transcribing";
        worker.execute(() -> {
            try {
                long c = ensureModel();
                if (c == 0) {
                    call.reject("The speech model couldn't be loaded on this phone. You can still type your dream.");
                    return;
                }
                if (pcm.length < RATE / 2) {
                    JSObject empty = new JSObject();
                    empty.put("text", "");
                    empty.put("seconds", seconds);
                    call.resolve(empty);
                    return;
                }
                int threads = Math.max(2, Math.min(6, Runtime.getRuntime().availableProcessors() - 2));
                long t0 = System.currentTimeMillis();
                String text = nativeTranscribe(c, pcm, threads);
                Log.i(TAG, "transcribed " + Math.round(seconds) + " s of audio in " + (System.currentTimeMillis() - t0) + " ms");
                if (text == null) {
                    call.reject("Stopped.");
                    return;
                }
                JSObject r = new JSObject();
                r.put("text", cleanText(text));
                r.put("seconds", seconds);
                call.resolve(r);
            } finally {
                state = "idle";
            }
        });
    }

    /** Whisper marks silence and noises like "[BLANK_AUDIO]" or "(birds chirping)"; those aren't part of the dream. */
    static String cleanText(String text) {
        return text.replaceAll("\\[[^\\]]*\\]", " ").replaceAll("\\((?:[a-z ]+)\\)", " ").replaceAll("\\s+", " ").trim();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        if (recording) {
            stopRecorder();
            synchronized (lock) {
                samples = new short[RATE * 30];
                count = 0;
            }
            state = "idle";
        } else if ("transcribing".equals(state)) {
            nativeCancel();
        }
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("state", state);
        r.put("seconds", count / (double) RATE);
        r.put("level", level);
        r.put("progress", "transcribing".equals(state) ? nativeProgress() : 0);
        call.resolve(r);
    }

    /**
     * Test hook, debug builds only: transcribes a 16 kHz mono 16-bit WAV file from the app's own files
     * folder, so the emulator tests can check Whisper without a microphone. Release builds refuse it.
     */
    @PluginMethod
    public void transcribeFile(PluginCall call) {
        if ((getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
            call.reject("Not available.");
            return;
        }
        String name = call.getString("name", "");
        File f = new File(getContext().getFilesDir(), name);
        if (name.isEmpty() || name.contains("/") || !f.isFile()) {
            call.reject("No such test file.");
            return;
        }
        try (InputStream in = new FileInputStream(f)) {
            byte[] all = new byte[(int) f.length()];
            int read = 0;
            while (read < all.length) {
                int n = in.read(all, read, all.length - read);
                if (n < 0) break;
                read += n;
            }
            int off = 44;
            int n = (read - off) / 2;
            float[] pcm = new float[Math.max(0, n)];
            for (int i = 0; i < n; i++) {
                short s = (short) ((all[off + 2 * i] & 0xff) | (all[off + 2 * i + 1] << 8));
                pcm[i] = s / 32768.0f;
            }
            transcribe(call, pcm, n / (double) RATE);
        } catch (Exception e) {
            call.reject("Couldn't read the test file.");
        }
    }

    private void loadModelInBackground() {
        if (ctx != 0 || loading) return;
        worker.execute(this::ensureModel);
    }

    private long ensureModel() {
        if (ctx == 0) {
            loading = true;
            long t0 = System.currentTimeMillis();
            ctx = nativeLoadAsset(getContext().getAssets(), MODEL_ASSET);
            Log.i(TAG, "model load " + (ctx != 0 ? "ok" : "failed") + " in " + (System.currentTimeMillis() - t0) + " ms");
            loading = false;
        }
        return ctx;
    }

    @Override
    protected void handleOnDestroy() {
        recording = false;
        nativeCancel();
        worker.execute(() -> {
            if (ctx != 0) {
                nativeFree(ctx);
                ctx = 0;
            }
        });
        worker.shutdown();
    }
}
