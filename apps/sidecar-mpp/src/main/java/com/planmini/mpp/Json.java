package com.planmini.mpp;

/**
 * 极简 JSON 输出工具（零第三方依赖）：只覆盖 sidecar 需要的形状。
 * 转义规则按 RFC 8259：引号/反斜杠/控制字符，非 ASCII 原样输出（HTTP 层 UTF-8）。
 */
final class Json {

    private Json() {
        // 工具类不实例化
    }

    /** 字符串字面量（含引号），null 输出 null */
    static String str(String value) {
        if (value == null) {
            return "null";
        }
        StringBuilder sb = new StringBuilder(value.length() + 8);
        sb.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        sb.append('"');
        return sb.toString();
    }

    /** 数字字面量：整数走整型输出，避免 1.0 尾巴 */
    static String num(double value) {
        if (value == Math.rint(value) && !Double.isInfinite(value) && Math.abs(value) < 1e15) {
            return String.valueOf((long) value);
        }
        return String.valueOf(value);
    }

    /** 简单对象构建器：按序拼 key:value，逗号自动管理 */
    static final class Obj {
        private final StringBuilder sb = new StringBuilder(128);
        private boolean first = true;

        Obj() {
            sb.append('{');
        }

        Obj put(String key, String rawValue) {
            if (!first) {
                sb.append(',');
            }
            first = false;
            sb.append(Json.str(key)).append(':').append(rawValue);
            return this;
        }

        Obj str(String key, String value) {
            return put(key, Json.str(value));
        }

        Obj num(String key, double value) {
            return put(key, Json.num(value));
        }

        Obj raw(String key, StringBuilder value) {
            return put(key, value.toString());
        }

        Obj raw(String key, Arr value) {
            return put(key, value.toString());
        }

        Obj raw(String key, String value) {
            return put(key, value);
        }

        Obj bool(String key, boolean value) {
            return put(key, value ? "true" : "false");
        }

        String build() {
            return sb.append('}').toString();
        }

        @Override
        public String toString() {
            return build();
        }
    }

    /** 简单数组构建器 */
    static final class Arr {
        private final StringBuilder sb = new StringBuilder(64);
        private boolean first = true;

        Arr() {
            sb.append('[');
        }

        Arr item(String rawValue) {
            if (!first) {
                sb.append(',');
            }
            first = false;
            sb.append(rawValue);
            return this;
        }

        Arr str(String value) {
            return item(Json.str(value));
        }

        String build() {
            return sb.append(']').toString();
        }

        @Override
        public String toString() {
            return build();
        }
    }
}
