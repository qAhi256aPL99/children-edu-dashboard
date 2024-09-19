import React, { useEffect, useState } from 'react';
import axios from 'axios';
import UserForm from './component/UserForm';
import UserList from './component/UserList';

const App = () => {
    const [users, setUsers] = useState([]);

    const fetchUsers = async () => {
        const response = await axios.get('http://localhost:5000/api/users');
        setUsers(response.data);
    };

    useEffect(() => {
        fetchUsers();
    }, []);

    const handleUserAdded = (newUser) => {
        setUsers([...users, newUser]);
    };

    return (
        <div>
            <h1>User Management</h1>
            <UserForm onUserAdded={handleUserAdded} />
            <UserList users={users} />
        </div>
    );
};

export default App;
