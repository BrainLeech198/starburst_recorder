package com.starburst.recorder;

import android.content.Context;
import android.os.SystemClock;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.URL;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/** Streaming HTTPS bridge that trusts only the user-pinned root for the requested LAN origin. */
@CapacitorPlugin(name = "LocalServerHttp")
public class LocalServerHttpPlugin extends Plugin {
    private static final int MAX_ACTIVE_REQUESTS = 12;
    private static final int MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024;
    private static final int MAX_BRIDGE_CHUNK_BYTES = 192 * 1024;
    private static final long REQUEST_IDLE_TIMEOUT_MS = 2 * 60 * 1000;
    private static final Set<String> REQUEST_HEADERS = new HashSet<>(Arrays.asList(
            "authorization", "content-type", "x-chunk-sha256"
    ));
    private static final Set<String> RESPONSE_HEADERS = new HashSet<>(Arrays.asList(
            "cache-control", "content-length", "content-type", "etag", "retry-after"
    ));

    private final Map<String, LocalRequest> requests = new ConcurrentHashMap<>();
    private final Object requestLock = new Object();
    private final ExecutorService ioExecutor = Executors.newFixedThreadPool(4);
    private final ExecutorService cancelExecutor = Executors.newSingleThreadExecutor();
    private ScheduledExecutorService cleanupExecutor;

    @Override
    public void load() {
        super.load();
        cleanupExecutor = Executors.newSingleThreadScheduledExecutor();
        cleanupExecutor.scheduleAtFixedRate(this::expireIdleRequests, 30, 30, TimeUnit.SECONDS);
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (cleanupExecutor != null) cleanupExecutor.shutdownNow();
        for (LocalRequest request : requests.values()) request.close();
        requests.clear();
        cancelExecutor.shutdownNow();
        ioExecutor.shutdownNow();
    }

    @PluginMethod
    public void openRequest(PluginCall call) {
        submit(call, () -> {
            String requestId = requiredString(call, "requestId");
            String origin = requiredString(call, "origin");
            String url = requiredString(call, "url");
            String method = requiredString(call, "method").toUpperCase(Locale.ROOT);
            Long bodyLength = call.getLong("bodyLength");
            if (bodyLength == null || bodyLength < 0 || bodyLength > MAX_REQUEST_BODY_BYTES) {
                throw new IllegalArgumentException("LOCAL_SYNC_REQUEST_BODY_INVALID");
            }
            JSONObject headers = call.getObject("headers");
            LocalRequest request = LocalRequest.open(
                    getContext().getApplicationContext(),
                    requestId,
                    origin,
                    url,
                    method,
                    bodyLength,
                    headers
            );
            synchronized (requestLock) {
                if (requests.size() >= MAX_ACTIVE_REQUESTS || requests.containsKey(requestId)) {
                    request.close();
                    throw new IllegalStateException("LOCAL_SYNC_REQUEST_LIMIT");
                }
                requests.put(requestId, request);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void writeRequestChunk(PluginCall call) {
        submit(call, () -> {
            LocalRequest request = request(call);
            String encoded = requiredString(call, "chunkBase64");
            if (encoded.length() > 4 * ((MAX_BRIDGE_CHUNK_BYTES + 2) / 3)) {
                throw new IllegalArgumentException("LOCAL_SYNC_REQUEST_CHUNK_TOO_LARGE");
            }
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            if (bytes.length == 0 || bytes.length > MAX_BRIDGE_CHUNK_BYTES) {
                throw new IllegalArgumentException("LOCAL_SYNC_REQUEST_CHUNK_INVALID");
            }
            request.write(bytes);
            call.resolve();
        });
    }

    @PluginMethod
    public void finishRequest(PluginCall call) {
        submit(call, () -> {
            LocalRequest request = request(call);
            LocalRequest.ResponseInfo response = request.finish();
            if (!response.hasBody) requests.remove(request.id, request);
            JSObject result = new JSObject();
            result.put("status", response.status);
            result.put("headers", response.headers);
            result.put("hasBody", response.hasBody);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void readResponseChunk(PluginCall call) {
        submit(call, () -> {
            LocalRequest request = request(call);
            Integer requestedSize = call.getInt("maxBytes");
            if (requestedSize == null || requestedSize < 1 || requestedSize > MAX_BRIDGE_CHUNK_BYTES) {
                throw new IllegalArgumentException("LOCAL_SYNC_RESPONSE_CHUNK_INVALID");
            }
            byte[] bytes = request.read(requestedSize);
            JSObject result = new JSObject();
            result.put("done", bytes == null);
            result.put("chunkBase64", bytes == null ? "" : Base64.encodeToString(bytes, Base64.NO_WRAP));
            if (bytes == null) requests.remove(request.id, request);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void cancelRequest(PluginCall call) {
        if (cancelExecutor.isShutdown()) {
            call.resolve();
            return;
        }
        try {
            cancelExecutor.execute(() -> {
                try {
                    String requestId = requiredString(call, "requestId");
                    LocalRequest request = requests.remove(requestId);
                    if (request != null) request.close();
                    call.resolve();
                } catch (Exception error) {
                    call.reject(error.getMessage() == null ? "LOCAL_SYNC_CANCEL_FAILED" : error.getMessage(), error);
                }
            });
        } catch (RuntimeException rejected) {
            call.resolve();
        }
    }

    private void submit(PluginCall call, IoAction action) {
        if (ioExecutor.isShutdown()) {
            call.reject("LOCAL_SYNC_TRANSPORT_STOPPED");
            return;
        }
        ioExecutor.execute(() -> {
            try {
                action.run();
            } catch (Exception error) {
                String requestId = call.getString("requestId");
                if (requestId != null) {
                    LocalRequest request = requests.remove(requestId);
                    if (request != null) request.close();
                }
                call.reject(error.getMessage() == null ? "LOCAL_SYNC_TRANSPORT_FAILED" : error.getMessage(), error);
            }
        });
    }

    private LocalRequest request(PluginCall call) {
        String requestId = call.getString("requestId");
        LocalRequest request = requestId == null ? null : requests.get(requestId);
        if (request == null) throw new IllegalStateException("LOCAL_SYNC_REQUEST_NOT_FOUND");
        request.touch();
        return request;
    }

    private void expireIdleRequests() {
        long now = SystemClock.elapsedRealtime();
        for (Map.Entry<String, LocalRequest> entry : requests.entrySet()) {
            LocalRequest request = entry.getValue();
            if (now - request.lastTouched > REQUEST_IDLE_TIMEOUT_MS && requests.remove(entry.getKey(), request)) {
                request.close();
            }
        }
    }

    private static String requiredString(PluginCall call, String key) {
        String value = call.getString(key);
        if (value == null || value.isEmpty()) throw new IllegalArgumentException("LOCAL_SYNC_REQUEST_INVALID");
        return value;
    }

    private interface IoAction {
        void run() throws Exception;
    }

    private static final class LocalRequest {
        private final String id;
        private final HttpsURLConnection connection;
        private final long expectedBodyLength;
        private long writtenBodyLength;
        private volatile long lastTouched = SystemClock.elapsedRealtime();
        private volatile OutputStream output;
        private volatile InputStream input;
        private volatile boolean finished;
        private final AtomicBoolean closed = new AtomicBoolean(false);

        private LocalRequest(String id, HttpsURLConnection connection, long expectedBodyLength) {
            this.id = id;
            this.connection = connection;
            this.expectedBodyLength = expectedBodyLength;
        }

        static LocalRequest open(
                Context context,
                String requestId,
                String origin,
                String requestUrl,
                String method,
                long bodyLength,
                JSONObject headers
        ) throws Exception {
            if (!requestId.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}")) {
                throw new IllegalArgumentException("LOCAL_SYNC_REQUEST_ID_INVALID");
            }
            if (!(method.equals("GET") || method.equals("POST") || method.equals("PUT") || method.equals("DELETE"))) {
                throw new IllegalArgumentException("LOCAL_SYNC_METHOD_NOT_ALLOWED");
            }

            String normalizedOrigin = LocalServerTrustVault.normalizeOrigin(origin);
            URI uri = new URI(requestUrl);
            String requestOrigin = "https://" + uri.getHost() + ":" + uri.getPort();
            String path = uri.getRawPath();
            if (!"https".equals(uri.getScheme())
                    || !normalizedOrigin.equals(requestOrigin)
                    || uri.getUserInfo() != null
                    || uri.getFragment() != null
                    || path == null
                    || !path.startsWith("/v1/")) {
                throw new IllegalArgumentException("LOCAL_SYNC_URL_NOT_ALLOWED");
            }

            LocalServerTrustVault trustVault = new LocalServerTrustVault(context);
            X509Certificate root = trustVault.getTrustedRootCertificate(normalizedOrigin);
            if (root == null) throw new IllegalStateException("LOCAL_SERVER_CERTIFICATE_NOT_TRUSTED");
            HttpsURLConnection connection = (HttpsURLConnection) new URL(requestUrl).openConnection();
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(60_000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod(method);
            connection.setRequestProperty("accept-encoding", "identity");
            connection.setSSLSocketFactory(createSocketFactory(root));
            if (bodyLength > 0) {
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bodyLength);
            }
            applyHeaders(connection, headers);
            return new LocalRequest(requestId, connection, bodyLength);
        }

        synchronized void write(byte[] bytes) throws Exception {
            ensureOpen();
            if (finished || bytes.length > expectedBodyLength - writtenBodyLength) {
                throw new IllegalStateException("LOCAL_SYNC_REQUEST_BODY_LENGTH_MISMATCH");
            }
            if (output == null) output = connection.getOutputStream();
            output.write(bytes);
            writtenBodyLength += bytes.length;
            touch();
        }

        synchronized ResponseInfo finish() throws Exception {
            ensureOpen();
            if (finished || writtenBodyLength != expectedBodyLength) {
                throw new IllegalStateException("LOCAL_SYNC_REQUEST_BODY_LENGTH_MISMATCH");
            }
            if (output != null) {
                output.close();
                output = null;
            }

            int status = connection.getResponseCode();
            if (status < 200 || status > 599) throw new IllegalStateException("LOCAL_SYNC_RESPONSE_STATUS_INVALID");
            JSObject headers = filteredResponseHeaders(connection.getHeaderFields());
            boolean bodyAllowed = status != 204 && status != 205 && status != 304;
            InputStream response = null;
            if (bodyAllowed) {
                try {
                    response = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                } catch (Exception ignored) {
                    response = connection.getErrorStream();
                }
            }
            input = response;
            finished = true;
            touch();
            boolean hasBody = input != null;
            if (!hasBody) close();
            return new ResponseInfo(status, headers, hasBody);
        }

        byte[] read(int maximumBytes) throws Exception {
            ensureOpen();
            if (!finished || input == null) throw new IllegalStateException("LOCAL_SYNC_RESPONSE_NOT_READY");
            byte[] buffer = new byte[maximumBytes];
            int count;
            do {
                count = input.read(buffer);
            } while (count == 0);
            touch();
            if (count < 0) {
                close();
                return null;
            }
            return count == buffer.length ? buffer : Arrays.copyOf(buffer, count);
        }

        void close() {
            if (!closed.compareAndSet(false, true)) return;
            OutputStream currentOutput = output;
            InputStream currentInput = input;
            try { if (currentOutput != null) currentOutput.close(); } catch (Exception ignored) {}
            try { if (currentInput != null) currentInput.close(); } catch (Exception ignored) {}
            connection.disconnect();
        }

        void touch() {
            lastTouched = SystemClock.elapsedRealtime();
        }

        private void ensureOpen() {
            if (closed.get()) throw new IllegalStateException("LOCAL_SYNC_REQUEST_CLOSED");
        }

        private static javax.net.ssl.SSLSocketFactory createSocketFactory(X509Certificate root) throws Exception {
            KeyStore trustStore = KeyStore.getInstance(KeyStore.getDefaultType());
            trustStore.load(null);
            trustStore.setCertificateEntry("local-server-root", root);
            TrustManagerFactory managerFactory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            managerFactory.init(trustStore);
            SSLContext context = SSLContext.getInstance("TLS");
            context.init(null, managerFactory.getTrustManagers(), new SecureRandom());
            return context.getSocketFactory();
        }

        private static void applyHeaders(HttpsURLConnection connection, JSONObject headers) throws Exception {
            if (headers == null) return;
            Iterator<String> names = headers.keys();
            while (names.hasNext()) {
                String name = names.next();
                String normalizedName = name.toLowerCase(Locale.ROOT);
                Object rawValue = headers.get(name);
                if (!REQUEST_HEADERS.contains(normalizedName) || !(rawValue instanceof String)) {
                    throw new IllegalArgumentException("LOCAL_SYNC_HEADER_NOT_ALLOWED");
                }
                String value = (String) rawValue;
                if (value.contains("\r") || value.contains("\n")) {
                    throw new IllegalArgumentException("LOCAL_SYNC_HEADER_INVALID");
                }
                connection.setRequestProperty(normalizedName, value);
            }
        }

        private static JSObject filteredResponseHeaders(Map<String, List<String>> source) {
            JSObject result = new JSObject();
            for (Map.Entry<String, List<String>> entry : source.entrySet()) {
                if (entry.getKey() == null || entry.getValue() == null) continue;
                String name = entry.getKey().toLowerCase(Locale.ROOT);
                if (!RESPONSE_HEADERS.contains(name)) continue;
                result.put(name, String.join(", ", entry.getValue()));
            }
            return result;
        }

        private static final class ResponseInfo {
            final int status;
            final JSObject headers;
            final boolean hasBody;

            ResponseInfo(int status, JSObject headers, boolean hasBody) {
                this.status = status;
                this.headers = headers;
                this.hasBody = hasBody;
            }
        }
    }
}
