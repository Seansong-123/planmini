package com.planmini.mpp;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

/**
 * PlanMini 本地 .mpp 转换 sidecar（D-80）。
 *
 * JDK 内置 HttpServer，端口 8377，只绑 127.0.0.1：
 * - GET  /health  → {"ok":true,"mpxj":"版本"}
 * - POST /convert → body=原始 .mpp 字节（≤20MB），返回 PlanMiniFile JSON（含 importReport）；
 *                   解析失败返回 {"error":"PARSE_FAILED","detail":"..."}
 * 安全面：仅 127.0.0.1、无写盘、日志不打印任务内容、CORS 允许扩展与网页调用。
 */
public final class MppSidecar {

    static final int PORT = 8377;
    private static final int MAX_BODY_BYTES = 20 * 1024 * 1024;

    private MppSidecar() {
        // 入口类
    }

    public static void main(String[] args) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.createContext("/health", exchange -> {
            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                respondOptions(exchange);
                return;
            }
            guard(exchange, MppSidecar::handleHealth);
        });
        server.createContext("/convert", exchange -> {
            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                respondOptions(exchange);
                return;
            }
            guard(exchange, MppSidecar::handleConvert);
        });
        server.start();
        System.out.println("[mpp-sidecar] 监听 http://127.0.0.1:" + PORT
                + "（仅本机回环，无写盘）MPXJ=" + mpxjVersion());
    }

    /** CORS 预检（网页版 POST application/octet-stream 非简单请求，必须放行 OPTIONS） */
    private static void respondOptions(HttpExchange exchange) throws IOException {
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
        exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
        exchange.getResponseHeaders().set("Access-Control-Max-Age", "86400");
        exchange.sendResponseHeaders(204, -1);
        exchange.close();
    }

    private interface Handler {
        void handle(HttpExchange exchange) throws IOException;
    }

    /** 统一兜底：任何未捕获异常返回 500 JSON，不打任务内容 */
    private static void guard(HttpExchange exchange, Handler handler) throws IOException {
        try {
            handler.handle(exchange);
        } catch (Exception error) {
            respond(exchange, 500, errorJson("INTERNAL", String.valueOf(error.getMessage())));
        }
    }

    private static void handleHealth(HttpExchange exchange) throws IOException {
        if (!"GET".equals(exchange.getRequestMethod())) {
            respond(exchange, 405, errorJson("METHOD_NOT_ALLOWED", "仅支持 GET"));
            return;
        }
        String body = new Json.Obj()
                .bool("ok", true)
                .str("mpxj", mpxjVersion())
                .build();
        respond(exchange, 200, body);
    }

    private static void handleConvert(HttpExchange exchange) throws IOException {
        if (!"POST".equals(exchange.getRequestMethod())) {
            respond(exchange, 405, errorJson("METHOD_NOT_ALLOWED", "仅支持 POST"));
            return;
        }
        byte[] body;
        try {
            body = readBody(exchange.getRequestBody());
        } catch (BodyTooLargeException error) {
            respond(exchange, 200, errorJson("TOO_LARGE",
                    "文件超过 20MB 限制，请先在 MS Project 中精简后再试"));
            return;
        }
        if (body.length == 0) {
            respond(exchange, 200, errorJson("EMPTY_BODY", "请求体为空，请提交 .mpp 文件字节"));
            return;
        }
        try {
            PlanMiniMapper.ConversionResult result = PlanMiniMapper.convert(body);
            System.out.println("[mpp-sidecar] convert ok bytes=" + body.length);
            respond(exchange, 200, result.json());
        } catch (PlanMiniMapper.ParseException error) {
            System.out.println("[mpp-sidecar] convert failed bytes=" + body.length
                    + " code=PARSE_FAILED");
            respond(exchange, 200, errorJson("PARSE_FAILED", error.getMessage()));
        }
    }

    /** 请求体超过 20MB */
    private static final class BodyTooLargeException extends IOException {
        BodyTooLargeException() {
            super("body too large");
        }
    }

    /** 限量读取请求体，超出 20MB 直接报错并断流 */
    private static byte[] readBody(InputStream input) throws IOException {
        java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
        byte[] chunk = new byte[64 * 1024];
        int total = 0;
        int read;
        while ((read = input.read(chunk)) != -1) {
            total += read;
            if (total > MAX_BODY_BYTES) {
                throw new BodyTooLargeException();
            }
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    private static String errorJson(String code, String detail) {
        return new Json.Obj()
                .str("error", code)
                .str("detail", detail == null ? "" : detail)
                .build();
    }

    private static void respond(HttpExchange exchange, int status, String jsonBody)
            throws IOException {
        byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
        exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    /** mpxj 版本：Package 实现 info，缺省读 lib 目录 jar 文件名 / mpxj.version 标记 */
    private static String mpxjVersion() {
        Package pkg = PlanMiniMapper.class.getPackage();
        if (pkg != null && pkg.getImplementationVersion() != null) {
            return pkg.getImplementationVersion();
        }
        java.io.File dir = new java.io.File("lib");
        java.io.File[] jars = dir.listFiles(
                (d, name) -> name.startsWith("mpxj-") && name.endsWith(".jar"));
        if (jars != null && jars.length > 0) {
            String name = jars[0].getName();
            return name.substring("mpxj-".length(), name.length() - ".jar".length());
        }
        java.io.File versionFile = new java.io.File("mpxj.version");
        if (versionFile.isFile()) {
            try {
                return java.nio.file.Files.readString(versionFile.toPath()).trim();
            } catch (IOException ignored) {
                // fall through
            }
        }
        return "unknown";
    }
}
