"use client";

import * as AntIcons from "@ant-design/icons";
import { Layout, Menu, theme, Button } from "antd";
import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

const { Sider } = Layout;

function getIcon(iconName) {
   const Icon = AntIcons[iconName];
   return Icon ? <Icon /> : null;
}

function buildMenuItems(sidebarItems, userRole, contentTypes) {
   return sidebarItems
      .filter((item) => !item.requiredRole || item.requiredRole === userRole)
      .map((item) => {
         // Replace static "Content" children with dynamic content types
         if (item.key === "content-nav") {
            const dynamicChildren = contentTypes.map((ct) => ({
               key: `/admin/content?type=${ct._id}`,
               label: <Link href={`/admin/content?type=${ct._id}`}>{ct.name}</Link>,
            }));
            return {
               key: item.key,
               icon: getIcon(item.icon),
               label: item.label,
               children: [
                  {
                     key: "/admin/content",
                     label: <Link href="/admin/content">All content</Link>,
                  },
                  ...dynamicChildren,
               ],
            };
         }

         if (item.children) {
            return {
               key: item.key,
               icon: getIcon(item.icon),
               label: item.label,
               children: item.children.map((child) => ({
                  key: child.key,
                  label: <Link href={child.path}>{child.label}</Link>,
               })),
            };
         }
         return {
            key: item.key,
            icon: getIcon(item.icon),
            label: <Link href={item.path}>{item.label}</Link>,
         };
      });
}

export function AdminSidebar({ sidebarItems = [], title = "CMS", session, backHref, backLabel = "Back to CMS", mode = "dark" }) {
   const pathname = usePathname();
   const searchParams = useSearchParams();
   const router = useRouter();
   const { token } = theme.useToken();
   const userRole = session?.role;
   const [contentTypes, setContentTypes] = useState([]);

   const fetchContentTypes = useCallback(async () => {
      try {
         const res = await fetch("/api/content-types");
         const json = await res.json();
         if (res.ok) setContentTypes(json.data ?? []);
      } catch {
         /* ignore */
      }
   }, []);

   useEffect(() => {
      fetchContentTypes();
   }, [fetchContentTypes, pathname]);

   const menuItems = buildMenuItems(sidebarItems, userRole, contentTypes);

   // Build selected key — if on /admin/content with ?type= param, use full path+query
   const typeParam = searchParams.get("type");
   const selectedKey = pathname === "/admin/content" && typeParam ? `/admin/content?type=${typeParam}` : pathname;

   async function handleLogout() {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/admin/login");
   }

   return (
      <Sider
         breakpoint="lg"
         collapsedWidth={64}
         theme={mode}
         width={232}
         style={{
            fontFamily: token.fontFamily,
            borderRight: `1px solid ${token.colorBorderSecondary}`,
            height: "100vh",
            position: "sticky",
            top: 0,
            overflow: "hidden",
         }}
      >
         <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
         {backHref ? (
            <Link
               href={backHref}
               style={{
                  padding: "0 16px",
                  color: token.colorTextSecondary,
                  fontWeight: 500,
                  fontSize: 13,
                  borderBottom: `1px solid ${token.colorBorderSecondary}`,
                  height: 55,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
               }}
            >
               <AntIcons.ArrowLeftOutlined />
               <span>{backLabel}</span>
            </Link>
         ) : (
            <div
               style={{
                  padding: "0 16px",
                  color: token.colorText,
                  fontWeight: 600,
                  fontSize: 14,
                  letterSpacing: "0.02em",
                  borderBottom: `1px solid ${token.colorBorderSecondary}`,
                  height: 55,
                  display: "flex",
                  alignItems: "center",
               }}
            >
               {title}
            </div>
         )}
         <Menu
            theme={mode}
            mode="inline"
            selectedKeys={[selectedKey]}
            defaultOpenKeys={["content-nav"]}
            style={{ borderInlineEnd: "none", fontFamily: token.fontFamily, flex: 1, overflowY: "auto" }}
            items={menuItems}
         />

         {session && (
            <div
               style={{
                  padding: "10px 16px",
                  borderTop: `1px solid ${token.colorBorderSecondary}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
               }}
            >
               <div style={{ overflow: "hidden", minWidth: 0 }}>
                  {session.name && (
                     <div
                        style={{
                           color: token.colorTextSecondary,
                           fontSize: 12,
                           overflow: "hidden",
                           textOverflow: "ellipsis",
                           whiteSpace: "nowrap",
                        }}
                     >
                        {session.name}
                     </div>
                  )}
                  <div
                     style={{
                        color: token.colorTextSecondary,
                        fontSize: 12,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                     }}
                  >
                     {session.email}
                  </div>
               </div>
               <Button
                  type="text"
                  size="small"
                  icon={<AntIcons.LogoutOutlined />}
                  onClick={handleLogout}
                  style={{ color: token.colorTextTertiary, flexShrink: 0 }}
               />
            </div>
         )}

         <div
            style={{
               padding: `${token.paddingXS}px ${token.padding}px`,
               color: token.colorTextQuaternary,
               fontSize: 11,
               textAlign: "center",
            }}
         >
            Developed by Premastlab
         </div>
         </div>
      </Sider>
   );
}
