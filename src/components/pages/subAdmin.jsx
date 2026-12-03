/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable no-unused-vars */
import Spinner from "../Spinner";
import { Col, Form, Input, Modal, message } from "antd";
import React, { useEffect, useState } from "react";
import Select from "react-select";
import { apiRequest } from "../../api/auth_api";
import ProductTable from '../DataTable/productTable';
import { edit2, trash } from "../icons/icon";
import { buildPagesWithProfile, parseAdminPages, parseAdminProfile } from "../../lib/adminSession";
import {
  CARE_NAVIGATOR_PAGES,
  NAVIGATOR_BLOCKED_PAGES,
  NAVIGATOR_ROLES,
  PAGE_PERMISSION_OPTIONS,
  adminImageUrl,
  getNavigatorRole,
  isNavigatorRoleValue,
  navigatorRoleInfo,
} from "../../lib/adminPermissions";
import NavigatorRoleBadge from "../careNavigator/NavigatorRoleBadge";
import { uploadFile } from "../../api/careNavigatorApi";
import StaffAvatar from "../careNavigator/StaffAvatar";
import useStaffDirectory from "../careNavigator/useStaffDirectory";
import { invalidateCurrentStaff } from "../careNavigator/useCurrentStaff";
import { invalidateStaffDirectory } from "../careNavigator/useStaffDirectory";

// Labels come from lib/adminPermissions so they always match sidebar items and
// route guards. (Legacy "Charity" / "Financing" / "Clinics" matched no page.)
const pagesOptions = PAGE_PERMISSION_OPTIONS;

const ROLE_OPTIONS = [
  { value: "sub_admin", label: "Sub Admin (custom pages)" },
  ...NAVIGATOR_ROLES.map((r) => ({ value: r.value, label: "Ask FareVet · " + r.label })),
];

/** "sub_admin" or one of the three Ask FareVet navigator roles. */
const roleOfRow = (row) => getNavigatorRole(row) || "sub_admin";
const SubAdmin = () => {
  // Live staff list (duplicate-email rows merged) to flag accounts that share an email.
  const staffDirectory = useStaffDirectory();
  // states-------
  const [isProcessing, setIsProcessing] = useState(false);
  const [isProcessing2, setIsProcessing2] = useState(false);
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(false);
  const [lastId, setLastId] = useState(1);
  const [categories, setCategories] = useState([1, 2, 3]);
  const [lastId2, setLastId2] = useState(0);
  const [selectPages, setselectPages] = useState([]);
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedItem2, setselectedItem2] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [role, setRole] = useState("sub_admin");
  const [roleFilter, setRoleFilter] = useState("all");
  const isNavigator = isNavigatorRoleValue(role);
  // Navigator profile (stored as markers in `pages` until admin.name / admin.image exist)
  const [profileName, setProfileName] = useState("");
  const [profileImage, setProfileImage] = useState("");
  const [photoUploading, setPhotoUploading] = useState(false);

  const handlePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      message.error("Please choose an image file.");
      return;
    }
    setPhotoUploading(true);
    try {
      setProfileImage(await uploadFile(file));
    } catch {
      message.error("Photo upload failed. Please try again.");
    } finally {
      setPhotoUploading(false);
    }
  };

  const pagesPayload = () =>
    JSON.stringify(
      buildPagesWithProfile(
        (selectPages || []).map((item) => item?.value || item?.label),
        { name: profileName, image: profileImage, role: isNavigator ? role : "" },
      ),
    );
  const [form] = Form.useForm();

  const handleChange = (selectedOption) => {
    const next = selectedOption || [];
    setselectPages(next);
    // Removing "My Work" turns a navigator back into a plain sub-admin; adding it
    // to a plain sub-admin makes them a Care Navigator. Otherwise keep the role.
    const hasWork = next.some((o) => o.value === "My Work");
    if (isNavigator && !hasWork) setRole("sub_admin");
    if (!isNavigator && hasWork) setRole("care_navigator");
  };

  // Navigator roles = a sub-admin with the navigator page preset + an "@role=" marker.
  // admin_type stays "sub_admin" so the existing api.php add/update/list and quote
  // assignment keep working. Navigators never get the main Dashboard.
  // TODO: Connect api.php — add an `admin_role` column (see BACKEND_SCHEMA_AND_API.md).
  const handleRoleChange = (event) => {
    const nextRole = event.target.value;
    setRole(nextRole);
    if (isNavigatorRoleValue(nextRole)) {
      const current = (selectPages || []).map((o) => o.value);
      const merged = Array.from(new Set([...CARE_NAVIGATOR_PAGES, ...current])).filter(
        (page) => !NAVIGATOR_BLOCKED_PAGES.includes(page),
      );
      setselectPages(merged.map((page) => ({ value: page, label: page })));
    } else {
      setselectPages((selectPages || []).filter((o) => !CARE_NAVIGATOR_PAGES.includes(o.value) || o.value === "Quotes"));
    }
  };

  useEffect(() => {
    if (selectedItem2) {
      const parsedPages = parseAdminPages(selectedItem2.pages);
      const formattedPages = parsedPages.map(page => ({ value: page, label: page }));
      setselectPages(formattedPages);
      setRole(roleOfRow(selectedItem2));
      const profile = parseAdminProfile(selectedItem2.pages);
      setProfileName(profile.name);
      setProfileImage(profile.image);
      form.setFieldsValue({
        email: selectedItem2?.email,
      });
      setIsEditMode(true);
    } else {
      form.setFieldsValue({
        email: '',
        password: '',
        pages: [],
      })
      setIsEditMode(false);
      setRole("sub_admin");
      setProfileName("");
      setProfileImage("");
    }
  }, [selectedItem2, form]);

  console.log(selectedItem2);

  // Navigators can't be given the main Dashboard (Super Admin only).
  const visiblePageOptions = isNavigator
    ? pagesOptions.filter((o) => !NAVIGATOR_BLOCKED_PAGES.includes(o.value))
    : pagesOptions;

  const filteredRows = (categories || []).filter((row) => {
    if (roleFilter === "all" || !row || typeof row !== "object") return true;
    const r = roleOfRow(row);
    if (roleFilter === "navigators") return isNavigatorRoleValue(r);
    return r === roleFilter;
  });

  const getFilteredOptions = () => {
    const selectedValues = selectPages.map(option => option.value);
    return pagesOptions.filter(option => !selectedValues.includes(option.value));
  };

  // Members see the navigator's display name on every reply, so it is required for navigator roles.
  const profileMissing = () => {
    if (isNavigator && !profileName.trim()) {
      message.error("Please enter the navigator's display name (shown to members in Ask FareVet chat).");
      return true;
    }
    return false;
  };

  const handleSubmit = async (value) => {
    if (profileMissing()) return;
    setIsProcessing(true)
    const body = new FormData();
    body.append("type", "add_data");
    body.append("table_name", 'admin');
    body.append("admin_type", 'sub_admin');
    body.append("email", value?.email);
    body.append("password", value?.password);
    body.append("pages", pagesPayload());
    console.log({ body });
    // return
    await apiRequest({ body })
      .then(async (res) => {
        setIsProcessing(false)
        if (res) {
          message.success("Sub-admin Added Successfully"); invalidateCurrentStaff(); invalidateStaffDirectory();
          form.resetFields();
          // Next "Add" must start empty (the reset effect only runs when the edited row changes).
          setselectPages([]);
          setRole("sub_admin");
          setProfileName("");
          setProfileImage("");
          handleFetchAdmin()
          setModalOpen(false)
        } else {
          message.error("Creation failed...");
        }
      })
      .catch((error) => {
        setIsProcessing(false)
      })
      .finally(() => {
        setIsProcessing(false)
      });
  }

  const handleSubmit2 = async (value) => {
    if (profileMissing()) return;
    setIsProcessing(true)
    const body = new FormData();
    body.append("type", "update_data");
    body.append("table_name", 'admin');
    body.append("admin_type", 'sub_admin');
    body.append("email", value?.email);
    // body.append("password", value?.password);
    body.append("pages", pagesPayload());
    body.append("id", selectedItem2?.id);
    console.log({ body });
    await apiRequest({ body })
      .then(async (res) => {
        setIsProcessing(false)
        if (res) {
          message.success("Sub-admin update Successfully"); invalidateCurrentStaff(); invalidateStaffDirectory();
          form.resetFields();
          setModalOpen(false)
          handleFetchAdmin()
          setselectPages([])
          setIsEditMode(false)
          setselectedItem2(null)
        } else {
          message.error("Creation failed...");
        }
      })
      .catch((error) => {
        setIsProcessing(false)
      })
      .finally(() => {
        setIsProcessing(false)
      });
  }

  const handleClick2 = (row) => {
    setselectedItem2(row);
    setModalOpen(true)
  };

  const handleFetchAdmin = async () => {
    setIsProcessing(true);
    try {
      const body = new FormData();
      body.append("type", "get_list");
      body.append("table_name", 'admin');
      // body.append("user_type", 'individual');
      body.append("page", lastId);
      const res = await apiRequest({ body });
      if (res && res.data && res.data.length > 0) {
        const subAdminUsers = res?.data?.filter((user) => user.admin_type === "sub_admin");
        setCategories(subAdminUsers);
        const totalCount = res?.count || 0;
        const pageCount = Math.ceil(totalCount / 10);
        setCount(pageCount);
      }
      setIsProcessing(false);
    } catch (error) {
      console.error(error);
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    handleFetchAdmin()
  }, [lastId,])

  const handleDelete = async (row) => {
    const body = new FormData();
    body.append("type", "delete_data");
    body.append("table_name", 'admin');
    body.append("admin_type", 'sub_admin');
    body.append("id", row?.id);
    console.log({ body });
    await apiRequest({ body })
      .then(async (res) => {
        if (res) {
          message.success("Sub-admin update Successfully"); invalidateCurrentStaff(); invalidateStaffDirectory();
          form.setFieldsValue({
            email: '',
            password: '',
            pages: [],
          })
          setModalOpen(false)
          handleFetchAdmin()
          setselectPages([])
          setIsEditMode(false)
          setselectedItem2(null)
        } else {
          message.error("Creation failed...");
        }
      })
      .catch((error) => {
        console.log(error);
      })
  };

  const columns = [
    {
      name: "Navigator",
      sortable: true,
      minwidth: "240px",
      selector: (row) => parseAdminProfile(row?.pages).name || row?.email || "",
      cell: (row) => {
        const profile = parseAdminProfile(row?.pages);
        const staff = { id: row?.id, name: profile.name || String(row?.email || "").split("@")[0], email: row?.email, image: adminImageUrl(profile.image) };
        return (
          <div className="flex items-center gap-2 py-2" style={{ minWidth: 0 }}>
            <StaffAvatar staff={staff} size={34} />
            <div style={{ minWidth: 0 }}>
              <div className="plusJakara_semibold" style={{ fontSize: 13 }}>
                {profile.name || <span style={{ color: "#9aa0ae" }}>No name set</span>}
              </div>
              {(() => {
                // Another account with the same email has the profile: chats from this
                // account show that profile, but this row should be cleaned up.
                const live = staffDirectory.find((s) => String(s.id) === String(row?.id));
                const primary = live?.duplicateOf ? staffDirectory.find((s) => String(s.id) === String(live.duplicateOf)) : null;
                return primary ? (
                  <div
                    className="plusJakara_medium"
                    title="Same email as another Sub-Admin account. Members see that account's name and photo for this one too. Delete this duplicate or give it its own profile."
                    style={{ fontSize: 11, color: "#a15c00", background: "#fff4df", borderRadius: 12, padding: "1px 8px", display: "inline-block", marginTop: 2 }}
                  >
                    Duplicate of {primary.name} (#{primary.id})
                  </div>
                ) : null;
              })()}
              <div className="plusJakara_regular" style={{ fontSize: 12, color: "#6b7084" }}>{row?.email}</div>
            </div>
          </div>
        );
      },
    },
    {
      name: "Role",
      minwidth: "240px",
      sortable: true,
      selector: (row) => navigatorRoleInfo(roleOfRow(row))?.label || "Sub Admin",
      cell: (row) => <NavigatorRoleBadge role={roleOfRow(row)} />,
    },
    {
      name: "Pages",
      allowoverflow: true,
      noSort: true,
      minwidth: "200px",
      cell: (row) => {
        return (
          <div className="flex plusJakara_semibold gap-1">
            {parseAdminPages(row.pages).join(', ') || 'No found'}
          </div>
        );
      },
    },
    {
      name: "Action",
      allowoverflow: true,
      noSort: true,
      minwidth: "112px",
      cell: (row) => {
        return (
          <div className="flex gap-1">
            <button
              style={{
                width: "24px",
                height: "24px",
                backgroundColor: "#ED5D67",
              }}
              onClick={() => handleDelete(row)}
              className="bg-[#ED5D67] flex justify-center rounded-3 items-center"
            >
              <img
                style={{ width: "14px", height: "auto" }}
                src={trash}
                alt=""
              />
            </button>
            <button
              style={{
                width: "24px",
                height: "24px",
                backgroundColor: "#54A6FF",
              }}
              onClick={() => handleClick2(row)}
              className="bg-[#54A6FF] flex justify-center rounded-3 items-center"
            >
              <img
                style={{ width: "14px", height: "auto" }}
                src={edit2}
                alt=""
              />
            </button>
          </div>
        );
      },
    },
    // {
    //   name: "Status",
    //   allowoverflow: true,
    //   cell: (row) => {
    //     return (
    //       <div className="flex gap-1">
    //         {
    //           <button
    //             style={{
    //               backgroundColor:
    //                 row?.status === "active" ? "#d15a5a" : "#06D6A0",
    //             }}
    //             disabled={loadingstatus}
    //             onClick={() => handleUpdate2(row)}
    //             className={`text_white flex justify-center rounded-2 py-1 px-2 items-center relative`}
    //           >
    //             {statusId === row?._id && loadingstatus ? (
    //               <Spinner size={15} color="inherit" />
    //             ) : row.status === "active" ? (
    //               "Deactivate now"
    //             ) : (
    //               "Activate now"
    //             )}
    //           </button>
    //         }
    //       </div>
    //     );
    //   },
    // },
  ];

  return (
    <>
      <div>
        <main className="lg:container p-4 mx-auto" style={{ minHeight: '90vh' }}>
          <div className="flex justify-between mb-4 gap-2 items-center w-full">
            <h4 className="plusJakara_bold mb-0">Sub-Admins</h4>
            <select
              className="form-select form-select-sm plusJakara_regular ms-auto"
              style={{ width: 260 }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter by role"
            >
              <option value="all">All roles</option>
              <option value="navigators">All Ask FareVet navigators</option>
              {NAVIGATOR_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
              <option value="sub_admin">Sub Admin (custom pages)</option>
            </select>
            <button onClick={() => setModalOpen(true)} className="bg_primary text_white px-3 py-2 rounded-3 plusJakara_medium">Add</button>
          </div>
          <div className="mt-3 ">
            {loading ? (
              <main className="my-5 d-flex w-100 justify-content-center align-items-center">
                <Spinner size={24} className="text_dark" />
              </main>
            ) : !categories || categories.length === 0 ? (
              <main className="my-5 d-flex w-100 justify-content-center align-items-center">
                <span className="text_secondary plusJakara_medium">
                  No Category Found
                </span>
              </main>
            ) : (
              <ProductTable
                count={count}
                loading={loading}
                setCurrentPage={setLastId2}
                currentPage={lastId2}
                columns={columns}
                data={filteredRows}
                setLastId={setLastId}
              />
            )}
          </div>
        </main>
      </div>

      <Modal
        open={modalOpen}
        onCancel={() => {
          setModalOpen(false)
          form.setFieldsValue({
            email: '',
            password: '',
            pages: [],
          })
          setIsEditMode(false)
          setselectPages([])
          setRole("sub_admin")
          setProfileName("")
          setProfileImage("")
        }}
        footer={null}
        maskClosable={false}
        centered
      >
        <Form
          className="flex flex-wrap"
          form={form}
          initialValues={{
            email: selectedItem2?.email,
          }}
          onFinish={isEditMode ? handleSubmit2 : handleSubmit}
        >
          <Col span={24} className="mt-">
            <h5 className="plusJakara_medium mb-3 text-[#252C32]">
              {isEditMode ? "Edit Sub-Admin" : "Add Sub-Admin"}{" "}
            </h5>
            <div className="d-flex align-items-center gap-3 mb-3">
              <StaffAvatar
                staff={{ name: profileName || form.getFieldValue("email") || "?", email: form.getFieldValue("email"), image: adminImageUrl(profileImage) }}
                size={64}
              />
              <div className="d-flex flex-column gap-1">
                <span className="plusJakara_medium">Profile photo</span>
                <div className="d-flex gap-2">
                  <label className="btn btn-sm btn-outline-secondary mb-0 plusJakara_medium" style={{ cursor: photoUploading ? "wait" : "pointer" }}>
                    {photoUploading ? "Uploading…" : profileImage ? "Change photo" : "Upload photo"}
                    <input type="file" accept="image/*" hidden onChange={handlePhoto} disabled={photoUploading} />
                  </label>
                  {profileImage ? (
                    <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => setProfileImage("")}>
                      Remove
                    </button>
                  ) : null}
                </div>
                <span className="plusJakara_regular" style={{ fontSize: 11, color: "#8a8c9b" }}>
                  Shown to members when this navigator replies.
                </span>
              </div>
            </div>
            <span className="plusJakara_medium">
              Navigator display name{isNavigator ? <span style={{ color: "#d4380d" }}> *</span> : null}
            </span>
            <Input
              size="large"
              className="plusJakara_regular mb-3 mt-1"
              placeholder="e.g. Jane Doe (shown to members on every reply)"
              maxLength={80}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
            <span className="plusJakara_medium">Email</span>
            <Form.Item
              name="email"
              rules={[
                {
                  required: true,
                  message: "Please enter the Email Address",
                },
                {
                  type: "email",
                  message: "Please enter the valid Email Address",
                },
              ]}
            >
              <Input
                size="large"
                className="plusJakara_regular"
                type="email"
                placeholder="Email address..."
              />
            </Form.Item>
            {!isEditMode && <>
              <span className="plusJakara_medium">Password</span>
              <Form.Item
                name="password"
                rules={[
                  {
                    required: true,
                    message: "Please enter the password",
                  },
                ]}
              >
                <Input
                  size="large"
                  className="plusJakara_regular"
                  type="text"
                  placeholder="Paddword"
                />
              </Form.Item>
            </>}
            <span className="plusJakara_medium">Role</span>
            <select
              className="form-select mb-3 mt-1 plusJakara_regular"
              value={role}
              onChange={handleRoleChange}
              aria-label="Role"
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {isNavigator ? (
              <p className="plusJakara_regular" style={{ fontSize: 12, color: "#6a38a0", marginTop: -6 }}>
                Lands on My Work and sees: {CARE_NAVIGATOR_PAGES.join(", ")} (plus Change Password). The main FareVet
                Dashboard is Super Admin only. Add or remove pages below.
              </p>
            ) : null}
            <span className="plusJakara_medium">Select Pages</span>
            <Select
              options={visiblePageOptions}
              value={selectPages}
              isMulti
              onChange={handleChange}
            />
          </Col>
          <div className="d-flex w-100 mt-4 justify-content-end">
            <button
              type="submit"
              disabled={isProcessing || isProcessing2}
              className="px-4 py-2 text_white rounded-3 bg_dark plusJakara_medium"
            >
              {isEditMode ? (
                isProcessing ? (
                  <Spinner color="inherit" size={16} />
                ) : (
                  "Update"
                )
              ) : isProcessing ? (
                <Spinner color="inherit" size={16} />
              ) : (
                "Continue"
              )}
            </button>
          </div>
        </Form>
      </Modal>
    </>
  );
};

export default SubAdmin;
