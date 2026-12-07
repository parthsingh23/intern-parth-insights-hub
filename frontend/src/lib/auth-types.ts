export type AuthenticatedUser = {
  user_id: number;
  username: string;
  full_name: string;
  email: string;
  role: string;
  region_scope: string | null;
  brand_scope: string | null;
  status: string;
  permissions: {
    view_dashboard: boolean;
    view_sales: boolean;
    export_data: boolean;
    use_ai_chat: boolean;
    manage_users: boolean;
  };
};

export type LoginResponse = {
  message: string;
  user: AuthenticatedUser;
};
