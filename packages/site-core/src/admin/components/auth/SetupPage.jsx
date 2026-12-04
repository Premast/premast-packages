"use client";

import { Button, Card, Form, Input, Typography, message, Flex, Result } from "antd";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const { Title, Text } = Typography;

// The sign-in screens sit outside the admin layout, so they take the
// admin mode as a prop: <SetupPage mode="light" /> (default "dark").
const AUTH_COLORS = {
  dark: { page: "#0a0a0a", card: "#141414", border: "#2a2a2a", title: "#e0e0e0" },
  light: { page: "#f6f6f7", card: "#ffffff", border: "rgba(9, 9, 11, 0.1)", title: "#18181b" },
};

export function SetupPage({ mode = "dark" } = {}) {
  const c = AUTH_COLORS[mode] ?? AUTH_COLORS.dark;
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [alreadySetup, setAlreadySetup] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((json) => {
        if (json.data?.setupComplete) {
          setAlreadySetup(true);
        }
      })
      .finally(() => setChecking(false));
  }, []);

  async function onFinish(values) {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Setup failed");
      message.success("Admin account created!");
      router.push("/admin");
    } catch (err) {
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (checking) return null;

  if (alreadySetup) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: "100vh", background: c.page }}>
        <Result
          status="info"
          title="Setup already complete"
          subTitle="An admin account already exists."
          extra={
            <Button type="primary" href="/admin/login">
              Go to Login
            </Button>
          }
        />
      </Flex>
    );
  }

  return (
    <Flex
      align="center"
      justify="center"
      style={{ minHeight: "100vh", background: c.page }}
    >
      <Card
        style={{
          width: 420,
          background: c.card,
          border: `1px solid ${c.border}`,
        }}
      >
        <Flex vertical gap={24}>
          <div>
            <Title level={4} style={{ margin: 0, color: c.title }}>
              Create Admin Account
            </Title>
            <Text type="secondary">
              Set up your first super admin to get started
            </Text>
          </div>

          <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
            <Form.Item
              name="name"
              label="Full Name"
              rules={[{ required: true, message: "Enter your name" }]}
            >
              <Input size="large" placeholder="Admin" />
            </Form.Item>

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
              rules={[
                { required: true, message: "Enter a password" },
                { min: 8, message: "At least 8 characters" },
              ]}
            >
              <Input.Password size="large" placeholder="Minimum 8 characters" />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={loading}
              >
                Create Account
              </Button>
            </Form.Item>
          </Form>
        </Flex>
      </Card>
    </Flex>
  );
}
