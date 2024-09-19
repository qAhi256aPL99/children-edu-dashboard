import React, { useState } from 'react';
import axios from 'axios';

const UserForm = ({ onUserAdded }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        const newUser = { name, email };

        try {
            const response = await axios.post('http://localhost:5000/api/users', newUser);
            onUserAdded(response.data);
            setName('');
            setEmail('');
        } catch (error) {
            console.error("There was an error creating the user!", error);
        }
    };

    return (
        <form onSubmit={handleSubmit}>
            <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name"
                required
            />
            <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                required
            />
            <button type="submit">Add User</button>
        </form>
    );
};

export default UserForm;
