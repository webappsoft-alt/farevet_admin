/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable no-unused-vars */
import Spinner from "../Spinner";
import { Col, Form, Input, Modal, message } from "antd";
import React, { useEffect, useState } from "react";
import Select from "react-select";
import { apiRequest } from "../../api/auth_api";
import ProductTable from '../DataTable/productTable';
import { edit2, trash } from "../icons/icon";
import { parseAdminPages } from "../../lib/adminSession";
import { CARE_NAVIGATOR_PAGES, PAGE_PERMISSION_OPTIONS } from "../../lib/adminPermissions";

// Labels come from lib/adminPermissions so they always match sidebar items and
// route guards. (Legacy "Charity" / "Financing" / "Clinics" matched no page.)
const pagesOptions = PAGE_PERMISSION_OPTIONS;

const ROLE_OPTIONS = [
  { value: "sub_admin", label: "Sub Admin (custom pages)" },
  { value: "care_navigator", label: "FareVet Care Navigator" },
];

const roleFromPages = (pages) => (pages.includes("My Work") ? "care_navigator" : "sub_admin");
const SubAdmin = () => {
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
  const [form] = Form.useForm();

  const handleChange = (selectedOption) => {
    const next = selectedOption || [];
    setselectPages(next);
    setRole(roleFromPages(next.map((o) => o.value)));
  };

  // Care Navigator = a sub-admin with the navigator page preset. admin_type stays
  // "sub_admin" so the existing api.php add/update/list and quote assignment keep working.
  // TODO: Connect api.php — add an `admin_role` column if roles need to diverge further.
  const handleRoleChange = (event) => {
    const nextRole = event.target.value;
    setRole(nextRole);
    if (nextRole === "care_navigator") {
      const current = (selectPages || []).map((o) => o.value);
      const merged = Array.from(new Set([...CARE_NAVIGATOR_PAGES, ...current]));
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
      setRole(roleFromPages(parsedPages));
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
    }
  }, [selectedItem2, form]);

  console.log(selectedItem2);

  const getFilteredOptions = () => {
    const selectedValues = selectPages.map(option => option.value);
    return pagesOptions.filter(option => !selectedValues.includes(option.value));
  };

  const handleSubmit = async (value) => {
    setIsProcessing(true)
    const body = new FormData();
    body.append("type", "add_data");
    body.append("table_name", 'admin');
    body.append("admin_type", 'sub_admin');
    body.append("email", value?.email);
    body.append("password", value?.password);
    body.append("pages", JSON.stringify(parseAdminPages((selectPages || []).map(item => item?.value || item?.label))));
    console.log({ body });
    // return
    await apiRequest({ body })
      .then(async (res) => {
        setIsProcessing(false)
        if (res) {
          message.success("Sub-admin Added Successfully");
          form.resetFields();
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
    setIsProcessing(true)
    const body = new FormData();
    body.append("type", "update_data");
    body.append("table_name", 'admin');
    body.append("admin_type", 'sub_admin');
    body.append("email", value?.email);
    // body.append("password", value?.password);
    body.append("pages", JSON.stringify(parseAdminPages((selectPages || []).map(item => item?.value || item?.label))));
    body.append("id", selectedItem2?.id);
    console.log({ body });
    await apiRequest({ body })
      .then(async (res) => {
        setIsProcessing(false)
        if (res) {
          message.success("Sub-admin update Successfully");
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
          message.success("Sub-admin update Successfully");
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
      name: "Email",
      sortable: true,
      selector: (row) => row?.email || 'example@example.com',
    },
    {
      name: "Role",
      minwidth: "160px",
      cell: (row) =>
        roleFromPages(parseAdminPages(row.pages)) === "care_navigator" ? (
          <span className="plusJakara_semibold" style={{ color: "#7222cf", background: "#efe3ff", borderRadius: 20, padding: "2px 9px", fontSize: 12 }}>
            FareVet Care Navigator
          </span>
        ) : (
          <span className="plusJakara_medium" style={{ color: "#5c6377", fontSize: 12 }}>Sub Admin</span>
        ),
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
                data={categories}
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
            {role === "care_navigator" ? (
              <p className="plusJakara_regular" style={{ fontSize: 12, color: "#6a38a0", marginTop: -6 }}>
                Care Navigators land on My Work and see only: {CARE_NAVIGATOR_PAGES.join(", ")} (plus Dashboard and
                Change Password). Add or remove pages below.
              </p>
            ) : null}
            <span className="plusJakara_medium">Select Pages</span>
            <Select
              options={pagesOptions}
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
                isProcessing2 ? (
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
