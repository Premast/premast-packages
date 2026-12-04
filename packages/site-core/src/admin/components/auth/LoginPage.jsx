"use client";

import { Button, Card, Form, Input, Typography, message, Flex } from "antd";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

const { Title, Text } = Typography;

// The sign-in screens sit outside the admin layout, so they take the
// admin mode as a prop: <LoginPage mode="light" /> (default "dark").
const AUTH_COLORS = {
  dark: { page: "#0a0a0a", card: "#141414", border: "#2a2a2a", title: "#e0e0e0" },
  light: { page: "#f6f6f7", card: "#ffffff", border: "rgba(9, 9, 11, 0.1)", title: "#18181b" },
};

export function LoginPage({ mode = "dark" } = {}) {
  const c = AUTH_COLORS[mode] ?? AUTH_COLORS.dark;
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/admin";
  const [loading, setLoading] = useState(false);

  async function onFinish(values) {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Login failed");
      router.push(callbackUrl);
    } catch (err) {
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex
      align="center"
      justify="center"
      style={{ minHeight: "100vh", background: c.page }}
    >
      <Card
        style={{
          width: 380,
          background: c.card,
          border: `1px solid ${c.border}`,
        }}
      >
        <Flex vertical gap={24}>
          <div>
            <Title level={4} style={{ margin: 0, color: c.title }}>
              Admin Login
            </Title>
            <Text type="secondary">Sign in to access the dashboard</Text>
          </div>

          <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
            <Form.Item
              name="email"
              label="Email"
              rules={[{ required: true, type: "email", message: "Enter a valid email" }]}
            >
              <Input size="large" placeholder="admin@example.com" />
            </Form.Item>

            <Form.Item
              name="password"
              label="Password"
              rules={[{ required: true, message: "Enter your password" }]}
            >
              <Input.Password size="large" placeholder="Password" />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={loading}
              >
                Sign In
              </Button>
            </Form.Item>
          </Form>
        </Flex>
      </Card>
    </Flex>
  );
}
